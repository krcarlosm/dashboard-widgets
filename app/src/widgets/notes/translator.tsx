import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Languages, Loader2, Replace, TextCursorInput, X } from 'lucide-react';
import { Button, FieldLabel, IconButton, Input, Select, TextArea } from '../../ui';
import type { WidgetContext } from '../../sdk/types';

// ─────────────────────────────────────────────────────────────────────────────
// Tradutor das Anotações: PT-BR ⇄ EN por um modelo local do LM Studio, chamado
// pelo agente (o texto não sai do computador). Prompt de sistema, glossário e
// modelo ficam no widget (entram nos backups); o endereço do servidor fica no agente.
// ─────────────────────────────────────────────────────────────────────────────

export type TranslateTarget = 'auto' | 'en' | 'pt';

export interface TranslatorConfig {
  model: string;
  systemPrompt: string;
  /** Uma entrada por linha: "termo em português = termo em inglês". */
  glossary: string;
}

export const DEFAULT_MODEL = 'google/gemma-4-e4b';
/** Sempre listados, mesmo com o LM Studio fechado. */
export const RECOMMENDED_MODELS = ['google/gemma-4-e4b', 'qwen/qwen3.5-9b'];

/** Mensagem do agente para o usuário; 404 = agente antigo, sem o tradutor. */
export function translatorError(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : '';
  if (message === 'Not Found' || /HTTP 404/.test(message)) return 'O agente local está desatualizado. Reinicie o agente para ativar o tradutor.';
  return message || fallback;
}

export const DEFAULT_SYSTEM_PROMPT = `You are a professional translator.
Translate between Brazilian Portuguese (pt-BR) and English (en-US).
- Keep the tone and register of the original text: formal stays formal, casual stays casual.
- Prefer established terminology over literal translations.
- Do not translate names, brands, codes, acronyms, units, code, file paths or URLs.
- Preserve the original formatting exactly: Markdown, line breaks, lists, tables and numbers. In pt-BR use a comma as the decimal separator; in English use a period.
- If a term is ambiguous, choose the most common meaning for the context of the text.`;

export const DEFAULT_GLOSSARY = `prazo = deadline
planilha = spreadsheet
reunião de alinhamento = alignment meeting`;

export const DEFAULT_TRANSLATOR: TranslatorConfig = { model: DEFAULT_MODEL, systemPrompt: DEFAULT_SYSTEM_PROMPT, glossary: DEFAULT_GLOSSARY };

/** "a = b" por linha → pares; linhas vazias ou sem "=" são ignoradas. */
export function parseGlossary(text: string): { source: string; target: string }[] {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const index = line.indexOf('=');
      if (index < 0) return null;
      const source = line.slice(0, index).trim();
      const target = line.slice(index + 1).trim();
      return source && target ? { source, target } : null;
    })
    .filter((entry): entry is { source: string; target: string } => entry !== null);
}

export const TARGET_LABELS: Record<'en' | 'pt', string> = { en: 'Inglês', pt: 'Português' };

export interface TranslationState {
  status: 'loading' | 'done' | 'error';
  /** O texto traduzido era um trecho selecionado (e não a anotação toda). */
  fromSelection: boolean;
  target: TranslateTarget;
  translation?: string;
  error?: string;
  seconds?: number;
  model?: string;
}

interface TranslateResponse {
  translation: string;
  target: 'en' | 'pt';
  model: string;
  seconds: number;
}

/** Estado e chamadas do tradutor. */
export function useTranslator(context: WidgetContext) {
  const [config, setConfig] = useState<TranslatorConfig>(DEFAULT_TRANSLATOR);
  const [state, setState] = useState<TranslationState | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void context.storage.get<TranslatorConfig>('translator').then((saved) => {
      if (saved) setConfig({ ...DEFAULT_TRANSLATOR, ...saved });
    });
  }, [context.storage]);

  const saveConfig = useCallback(
    async (next: TranslatorConfig) => {
      setConfig(next);
      await context.storage.set('translator', next);
    },
    [context.storage],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setState(null);
  }, []);

  const translate = useCallback(
    async (text: string, target: TranslateTarget, fromSelection: boolean) => {
      abortRef.current?.abort();
      if (!text.trim()) {
        setState({ status: 'error', target, fromSelection, error: 'Não há texto para traduzir.' });
        return;
      }
      if (!context.agentClient.isConnected) {
        setState({ status: 'error', target, fromSelection, error: 'Inicie o agente local para traduzir.' });
        return;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setState({ status: 'loading', target, fromSelection, model: config.model });
      try {
        const result = await context.agentClient.requestJson<TranslateResponse>('/translate', {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({ text, target, model: config.model, systemPrompt: config.systemPrompt, glossary: parseGlossary(config.glossary) }),
        });
        if (controller.signal.aborted) return;
        setState({ status: 'done', target: result.target, fromSelection, translation: result.translation, seconds: result.seconds, model: result.model });
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
        setState({ status: 'error', target, fromSelection, error: translatorError(err, 'Falha ao traduzir.') });
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    },
    [config, context.agentClient],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  return { config, saveConfig, state, translate, cancel, close: cancel };
}

/** Painel com o resultado (ou o andamento) da tradução, acima do rodapé. */
export function TranslationPanel({
  state,
  onClose,
  onInsert,
  onReplace,
}: {
  state: TranslationState;
  onClose: () => void;
  onInsert: (text: string) => void;
  onReplace: ((text: string) => void) | null;
}) {
  const [copied, setCopied] = useState(false);
  const title =
    state.status === 'loading'
      ? 'Traduzindo…'
      : state.status === 'error'
        ? 'Não foi possível traduzir'
        : `Tradução · ${TARGET_LABELS[state.target as 'en' | 'pt'] ?? ''}${state.seconds !== undefined ? ` · ${state.seconds.toFixed(0)} s` : ''}`;

  const copy = async () => {
    if (!state.translation) return;
    await navigator.clipboard.writeText(state.translation);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section
      aria-label="Tradução"
      style={{
        flexShrink: 0,
        maxHeight: '45%',
        display: 'flex',
        flexDirection: 'column',
        border: `1px solid ${state.status === 'error' ? 'var(--app-danger)' : 'var(--widget-accent-border)'}`,
        background: 'var(--widget-accent-soft)',
        borderRadius: '8px',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 6px 4px 8px', fontSize: '11px', fontWeight: 600, color: state.status === 'error' ? 'var(--app-danger)' : 'var(--widget-accent)' }}>
        {state.status === 'loading' ? <Loader2 size={12} className="spin" /> : <Languages size={12} />}
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        {state.status === 'done' && (
          <>
            <IconButton label={copied ? 'Copiado' : 'Copiar tradução'} icon={copied ? <Check size={12} /> : <Copy size={12} />} onClick={() => void copy()} />
            <IconButton label="Inserir no fim da anotação" icon={<TextCursorInput size={12} />} onClick={() => onInsert(state.translation!)} />
            {onReplace && <IconButton label={state.fromSelection ? 'Substituir o trecho selecionado' : 'Substituir a anotação'} icon={<Replace size={12} />} onClick={() => onReplace(state.translation!)} />}
          </>
        )}
        <IconButton label={state.status === 'loading' ? 'Cancelar tradução' : 'Fechar tradução'} icon={<X size={12} />} onClick={onClose} />
      </div>
      <div style={{ padding: '0 8px 6px', fontSize: '12px', lineHeight: 1.5, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: 'var(--app-text)', userSelect: 'text' }}>
        {state.status === 'loading' && (
          <span style={{ color: 'var(--app-muted)' }}>
            Usando {state.model} no LM Studio. Se o modelo não estiver carregado, o primeiro uso demora mais.
          </span>
        )}
        {state.status === 'error' && <span style={{ color: 'var(--app-danger)' }}>{state.error}</span>}
        {state.status === 'done' && state.translation}
      </div>
    </section>
  );
}

/** Configurações do tradutor (ocupa a área do editor). */
export function TranslatorSettings({
  context,
  config,
  onSave,
  onClose,
}: {
  context: WidgetContext;
  config: TranslatorConfig;
  onSave: (config: TranslatorConfig) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TranslatorConfig>(config);
  const [models, setModels] = useState<{ id: string; loaded: boolean | null }[]>([]);
  const [baseUrl, setBaseUrl] = useState('');
  const [savedBaseUrl, setSavedBaseUrl] = useState('');
  const [status, setStatus] = useState<string>('Consultando o LM Studio…');
  const [error, setError] = useState<string | null>(null);
  const id = context.instanceId;

  const loadModels = useCallback(async () => {
    if (!context.agentClient.isConnected) {
      setStatus('Inicie o agente local para listar os modelos.');
      return;
    }
    try {
      const data = await context.agentClient.requestJson<{ items: { id: string; loaded: boolean | null }[]; baseUrl: string }>('/translate/models');
      setModels(data.items);
      setBaseUrl((current) => current || data.baseUrl);
      setSavedBaseUrl(data.baseUrl);
      setStatus(`${data.items.length} modelo(s) no LM Studio.`);
    } catch (err) {
      setModels([]);
      setStatus(translatorError(err, 'Não foi possível consultar o LM Studio.'));
      try {
        const settings = await context.agentClient.requestJson<{ baseUrl: string }>('/translate/settings');
        setBaseUrl((current) => current || settings.baseUrl);
        setSavedBaseUrl(settings.baseUrl);
      } catch {
        // agente indisponível
      }
    }
  }, [context.agentClient]);

  useEffect(() => {
    void loadModels();
  }, [loadModels]);

  const save = async () => {
    setError(null);
    if (baseUrl.trim() && baseUrl.trim() !== savedBaseUrl) {
      try {
        await context.agentClient.requestJson('/translate/settings', { method: 'PUT', body: JSON.stringify({ baseUrl: baseUrl.trim() }) });
      } catch (err) {
        setError(translatorError(err, 'Endereço inválido.'));
        return;
      }
    }
    await onSave({ ...draft, model: draft.model.trim() || DEFAULT_MODEL });
    onClose();
  };

  // Recomendados primeiro, depois os demais do LM Studio e, por fim, um modelo digitado antes.
  const modelOptions = [
    ...RECOMMENDED_MODELS.map((id) => ({ id, loaded: models.find((model) => model.id === id)?.loaded ?? null, recommended: true })),
    ...models.filter((model) => !RECOMMENDED_MODELS.includes(model.id)).map((model) => ({ ...model, recommended: false })),
  ];
  if (draft.model && !modelOptions.some((model) => model.id === draft.model)) modelOptions.push({ id: draft.model, loaded: null, recommended: false });

  return (
    <div
      role="dialog"
      aria-label="Configurações do tradutor"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 2,
        background: 'var(--app-surface)',
        border: '1px solid var(--app-border)',
        borderRadius: '8px',
        padding: '8px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        overflowY: 'auto',
        fontSize: '12px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: 'var(--widget-accent)' }}>
        <Languages size={13} /> <span style={{ flex: 1 }}>Tradutor (LM Studio)</span>
        <IconButton label="Fechar configurações" icon={<X size={12} />} onClick={onClose} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
        <div>
          <FieldLabel htmlFor={`${id}-tr-model`}>Modelo</FieldLabel>
          {modelOptions.length ? (
            <Select id={`${id}-tr-model`} value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} style={{ width: '100%' }}>
              {modelOptions.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.id}
                  {model.recommended ? ' ★' : ''}
                  {model.loaded ? ' (carregado)' : ''}
                </option>
              ))}
            </Select>
          ) : (
            <Input id={`${id}-tr-model`} value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} style={{ width: '100%' }} />
          )}
        </div>
        <div>
          <FieldLabel htmlFor={`${id}-tr-url`}>Servidor</FieldLabel>
          <Input id={`${id}-tr-url`} value={baseUrl} placeholder="http://127.0.0.1:1234" onChange={(e) => setBaseUrl(e.target.value)} style={{ width: '100%' }} />
        </div>
      </div>
      <div style={{ fontSize: '10px', color: 'var(--app-muted)' }}>{status}</div>

      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '90px', flex: 1 }}>
        <FieldLabel htmlFor={`${id}-tr-prompt`}>Prompt de sistema</FieldLabel>
        <TextArea
          id={`${id}-tr-prompt`}
          value={draft.systemPrompt}
          onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
          spellCheck={false}
          style={{ flex: 1, minHeight: '80px', resize: 'vertical', fontSize: '11px', fontFamily: 'inherit' }}
        />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <FieldLabel htmlFor={`${id}-tr-glossary`}>Glossário (português = inglês, um por linha)</FieldLabel>
        <TextArea
          id={`${id}-tr-glossary`}
          value={draft.glossary}
          onChange={(e) => setDraft({ ...draft, glossary: e.target.value })}
          spellCheck={false}
          style={{ minHeight: '80px', resize: 'vertical', fontSize: '11px', fontFamily: 'inherit' }}
        />
      </div>
      {error && <div style={{ color: 'var(--app-danger)' }}>{error}</div>}
      <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button onClick={() => setDraft(DEFAULT_TRANSLATOR)} title="Volta modelo, prompt e glossário ao padrão">
          Restaurar padrão
        </Button>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" onClick={() => void save()}>
          Salvar
        </Button>
      </div>
    </div>
  );
}
