import { createDashboardBackup, db, PROFILE_STORAGE_KEY, type DashboardBackup } from './storage';
import { PRE_TABS_PROFILE_KEY } from './tabs';
import type { AgentClientProtocol } from './types';

// Backup automático diário. Os dados vivem no navegador (IndexedDB + localStorage),
// então é o app que gera o arquivo; o agente guarda o horário, diz se o backup
// está "devido" e mantém só os 10 automáticos mais recentes.
//
// Regra: se o último horário agendado (ex.: 16:30) já passou e não existe backup
// automático depois dele, faz agora. Verificado ao abrir o app, a cada minuto e
// quando o agente reconecta — assim um dia perdido é recuperado no dia seguinte.

export interface BackupStatus {
  enabled: boolean;
  time: string;
  directory: string;
  keepAuto: number;
  lastAuto: string | null;
  lastManual: string | null;
  lastSlot: string;
  due: boolean;
}

export interface AutoBackupState {
  running: boolean;
  lastAttemptAt: string | null;
  lastError: string | null;
}

const CHECK_INTERVAL_MS = 60_000;

let state: AutoBackupState = { running: false, lastAttemptAt: null, lastError: null };
const listeners = new Set<(next: AutoBackupState) => void>();

function setState(patch: Partial<AutoBackupState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener(state));
}

export function getAutoBackupState(): AutoBackupState {
  return state;
}

export function subscribeAutoBackup(listener: (next: AutoBackupState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function runAutoBackupIfDue(client: AgentClientProtocol): Promise<void> {
  if (state.running || !client.isConnected) return;
  // Dashboard recém-instalado, sem nada salvo ainda: não há o que copiar.
  if (!localStorage.getItem(PROFILE_STORAGE_KEY)) return;

  let status: BackupStatus;
  try {
    status = await client.requestJson<BackupStatus>('/backups/status');
  } catch {
    return; // agente fora do ar: tenta de novo no próximo ciclo
  }
  if (!status.due) return;

  setState({ running: true, lastAttemptAt: new Date().toISOString() });
  try {
    const backup = await createDashboardBackup('canvas-and-data');
    await client.requestJson('/backups?kind=auto', { method: 'POST', body: JSON.stringify(backup) });
    setState({ running: false, lastError: null });
  } catch (error) {
    setState({ running: false, lastError: error instanceof Error ? error.message : 'Falha no backup automático.' });
  }
}

/** Nome do backup feito com o perfil anterior às abas (depois de enviado ao agente). */
export const PRE_TABS_BACKUP_DONE_KEY = 'dashboard_pre_abas_backup';
let preTabsRunning = false;

/**
 * Migração para abas: o perfil antigo foi guardado no navegador antes de ser
 * regravado. Assim que o agente responde, ele vira um backup manual completo
 * (perfil antigo + dados atuais, que a migração não altera) na pasta de backups.
 */
export async function runPreTabsBackup(client: AgentClientProtocol): Promise<boolean> {
  if (preTabsRunning || !client.isConnected) return false;
  const raw = localStorage.getItem(PRE_TABS_PROFILE_KEY);
  if (!raw) return false;
  preTabsRunning = true;
  try {
    const backup: DashboardBackup = {
      format: 'dashboard-backup',
      version: 1,
      scope: 'canvas-and-data',
      exportedAt: new Date().toISOString(),
      profile: JSON.parse(raw),
      records: await db.kvStore.toArray(),
    };
    const result = await client.requestJson<{ name?: string }>('/backups?kind=manual', { method: 'POST', body: JSON.stringify(backup) });
    localStorage.setItem(PRE_TABS_BACKUP_DONE_KEY, result?.name ?? new Date().toISOString());
    localStorage.removeItem(PRE_TABS_PROFILE_KEY);
    window.dispatchEvent(new CustomEvent('dashboard:pre-tabs-backup'));
    return true;
  } catch {
    return false; // agente fora do ar ou erro: tenta de novo no próximo ciclo
  } finally {
    preTabsRunning = false;
  }
}

export function startAutoBackupScheduler(client: AgentClientProtocol): () => void {
  const check = () => {
    void runPreTabsBackup(client).finally(() => runAutoBackupIfDue(client));
  };
  const interval = window.setInterval(check, CHECK_INTERVAL_MS);
  // onStatusChange já chama o listener com o estado atual: cobre a abertura do app.
  const unsubscribe = client.onStatusChange((connected) => {
    if (connected) check();
  });
  return () => {
    window.clearInterval(interval);
    unsubscribe();
  };
}
