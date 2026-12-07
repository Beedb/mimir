/**
 * Importação de pacotes: leitura → validação → revisão → instalação/atualização.
 * Nada é gravado antes da confirmação do usuário.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { defaultDecisions } from '@/core/packages/diff';
import { applyUpdate, installPackage, planImport, type ImportPlan } from '@/core/packages/repository';
import { safeJsonParse } from '@/core/packages/validate';
import { notify } from '@/core/notifications/notify';
import { resolveSystem } from '@/systems/registry';
import { Badge, Button, Dialog, FileDrop, OriginBadge, TextArea, uiStyles } from '@/shared/components/ui';
import { formatBytes } from '@/shared/utilities/ids';
import { useSettings } from '@/app/providers/SettingsProvider';
import { DiffReview } from './DiffReview';
import s from '../packages.module.css';

export function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings } = useSettings();
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [fileInfo, setFileInfo] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const navigate = useNavigate();

  const reset = () => {
    setPlan(null);
    setFileInfo(null);
    setParseError(null);
    setDecisions({});
    setPaste('');
    setShowPaste(false);
  };
  const close = () => {
    reset();
    onClose();
  };

  const analyze = async (text: string, info: string) => {
    setBusy(true);
    setParseError(null);
    try {
      const raw = safeJsonParse(text);
      const p = await planImport(raw);
      setPlan(p);
      setFileInfo(info);
      if (p.kind === 'update') setDecisions(defaultDecisions(p.diff));
    } catch (e) {
      setParseError(e instanceof SyntaxError ? `JSON inválido: ${e.message}` : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const onFiles = async (files: File[]) => {
    const f = files[0]!;
    const warnMB = settings.files.largeFileWarningMB;
    if (f.size > warnMB * 1024 * 1024) notify.warning(`Arquivo grande (${formatBytes(f.size)}).`, 'A análise pode demorar alguns segundos.');
    if (!/\.json$/i.test(f.name) && f.type !== 'application/json') {
      setParseError('Selecione um arquivo .json de pacote do Mímir.');
      return;
    }
    await analyze(await f.text(), `${f.name} · ${formatBytes(f.size)}`);
  };

  const install = async () => {
    if (!plan || (plan.kind !== 'new' && plan.kind !== 'update')) return;
    setBusy(true);
    try {
      if (plan.kind === 'new') {
        await installPackage(plan.pkg, 'import');
        notify.success(`Pacote instalado: ${plan.pkg.name}`, `${plan.pkg.entries.length} assuntos · v${plan.pkg.version}`);
      } else {
        await applyUpdate(plan.pkg, plan.diff, decisions);
        const accepted = plan.diff.changes.filter((c) => decisions[c.key] !== false).length;
        notify.success(`Pacote atualizado: ${plan.pkg.name}`, `${accepted} de ${plan.diff.changes.length} alterações aplicadas.`);
      }
      const id = plan.pkg.id;
      close();
      navigate(`/pacotes/${encodeURIComponent(id)}`);
    } catch (e) {
      notify.error('Falha na importação', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <>
      {plan && <Button onClick={reset}>Escolher outro arquivo</Button>}
      <Button onClick={close}>Cancelar</Button>
      {plan?.kind === 'new' && (
        <Button variant="primary" icon="download" disabled={busy} onClick={install}>
          Instalar pacote
        </Button>
      )}
      {plan?.kind === 'update' && (
        <Button variant="primary" icon="refresh" disabled={busy} onClick={install}>
          Aplicar alterações selecionadas
        </Button>
      )}
    </>
  );

  return (
    <Dialog open={open} onClose={close} title="Importar pacote" footer={footer} wide={plan?.kind === 'update'}>
      {!plan && (
        <div className={uiStyles.stack}>
          <FileDrop accept=".json,application/json" onFiles={(f) => void onFiles(f)}>
            <strong>Arraste um pacote .json ou clique para escolher</strong>
            <span>O arquivo será validado e revisado antes de qualquer gravação.</span>
          </FileDrop>
          <div>
            <Button variant="ghost" size="sm" onClick={() => setShowPaste((v) => !v)}>
              {showPaste ? 'Ocultar' : 'Ou cole o JSON do pacote'}
            </Button>
            {showPaste && (
              <div className={uiStyles.stack} style={{ marginTop: 8 }}>
                <TextArea mono value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{"format": "mimir.package", ...}' rows={8} aria-label="JSON do pacote" />
                <Button disabled={!paste.trim() || busy} onClick={() => void analyze(paste, 'Texto colado')}>
                  Analisar
                </Button>
              </div>
            )}
          </div>
          {busy && <p className={uiStyles.muted}>Analisando…</p>}
          {parseError && (
            <p className={uiStyles.error} role="alert">
              {parseError}
            </p>
          )}
        </div>
      )}

      {plan?.kind === 'invalid' && (
        <div className={uiStyles.stack}>
          <p>
            <Badge tone="invalid" icon="alert">
              Pacote inválido
            </Badge>{' '}
            {fileInfo}
          </p>
          <p className={uiStyles.muted}>O arquivo não foi importado. Corrija os problemas abaixo:</p>
          <ul className={`${s.issues} ${s.issuesError}`}>
            {plan.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          <Warnings list={plan.warnings} />
        </div>
      )}

      {plan && plan.kind !== 'invalid' && (
        <div className={uiStyles.stack}>
          <PackageSummary pkg={plan.pkg} info={fileInfo} />
          {plan.kind === 'identical' && (
            <p>
              <Badge tone="valid" icon="check">
                Já instalado
              </Badge>{' '}
              Este pacote é idêntico ao que já está instalado. Nada a fazer.
            </p>
          )}
          {plan.kind === 'new' && plan.missingDependencies.length > 0 && (
            <p className={uiStyles.error}>
              Dependências ausentes: {plan.missingDependencies.join(', ')}. O pacote pode ser instalado, mas parte do conteúdo depende delas.
            </p>
          )}
          {plan.kind === 'update' && (
            <>
              <p>
                Já existe <strong>{plan.current.name}</strong> v{plan.current.version}.{' '}
                {plan.direction === 'upgrade' && <>Esta é uma versão mais nova (v{plan.pkg.version}).</>}
                {plan.direction === 'downgrade' && (
                  <Badge tone="warning" icon="alert">
                    Versão mais antiga (v{plan.pkg.version})
                  </Badge>
                )}
                {plan.direction === 'same-version' && <>Mesma versão, conteúdo diferente.</>} Revise e escolha quais alterações aceitar. Itens que
                você personalizou vêm desmarcados para preservar suas mudanças.
              </p>
              <DiffReview diff={plan.diff} decisions={decisions} onChange={setDecisions} />
            </>
          )}
          <Warnings list={plan.warnings} />
        </div>
      )}
    </Dialog>
  );
}

function Warnings({ list }: { list: string[] }) {
  if (!list.length) return null;
  return (
    <details>
      <summary>
        <Badge tone="warning" icon="alert">
          {list.length} aviso(s)
        </Badge>
      </summary>
      <ul className={`${s.issues} ${s.issuesWarn}`}>
        {list.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </details>
  );
}

function PackageSummary({ pkg, info }: { pkg: Extract<ImportPlan, { pkg: unknown }>['pkg']; info: string | null }) {
  const system = resolveSystem(pkg.system);
  return (
    <div className={uiStyles.stack}>
      <div className={uiStyles.row}>
        <h3 style={{ margin: 0 }}>{pkg.name}</h3>
        <span className={s.version}>v{pkg.version}</span>
        <OriginBadge origin={pkg.origin} />
        <Badge>{system.name}</Badge>
        {pkg.extends && <Badge icon="layers">Extensão de {pkg.extends}</Badge>}
      </div>
      {info && <span className={uiStyles.muted}>{info}</span>}
      {pkg.description && <p className={uiStyles.muted}>{pkg.description}</p>}
      <div className={s.summaryGrid}>
        <Stat value={pkg.entries.length} label="Assuntos" />
        <Stat value={pkg.categories.length} label="Categorias" />
        <Stat value={pkg.sources.length} label="Fontes" />
        <Stat value={Object.keys(pkg.rules?.formulas ?? {}).length} label="Fórmulas" />
        <Stat value={pkg.rules?.tables?.length ?? 0} label="Tabelas" />
      </div>
    </div>
  );
}

export function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className={s.stat}>
      <span className={s.statValue}>{value}</span>
      <span className={s.statLabel}>{label}</span>
    </div>
  );
}
