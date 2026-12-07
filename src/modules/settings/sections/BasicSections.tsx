import { useSettings } from '@/app/providers/SettingsProvider';
import { notify } from '@/core/notifications/notify';
import { Button, Checkbox, Field, Select, TextInput, uiStyles } from '@/shared/components/uiAll';
import { formatBytes } from '@/shared/utilities/ids';
import s from '../settings.module.css';

function Range({ id, value, min, max, step, onChange, format }: { id: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string }) {
  return (
    <div className={s.range}>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="tabular">{format(value)}</span>
    </div>
  );
}

const MAX_BANNER = 2 * 1024 * 1024;

export function GeneralSection() {
  const { settings, update } = useSettings();
  const g = settings.general;
  const set = (patch: Partial<typeof g>) => void update('general', patch);

  const onBanner = (file: File) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return notify.error('Use uma imagem PNG, JPG ou WEBP.');
    if (file.size > MAX_BANNER) return notify.error('Imagem muito grande', `Máximo de ${formatBytes(MAX_BANNER)} para o banner.`);
    const r = new FileReader();
    r.onload = () => set({ bannerImage: String(r.result) });
    r.readAsDataURL(file);
  };

  return (
    <>
      <div className={s.group}>
        <h3>Identidade</h3>
        <div className={s.fields}>
          <Field label="Como devo chamar você?" htmlFor="g-name" help="Usado na saudação do painel inicial.">
            <TextInput id="g-name" value={g.userName} maxLength={80} onChange={(e) => set({ userName: e.target.value })} />
          </Field>
          <Field label="Idioma" htmlFor="g-lang">
            <Select id="g-lang" value={g.language} onChange={() => undefined}>
              <option value="pt-BR">Português (Brasil)</option>
            </Select>
          </Field>
        </div>
        <Field label="Imagem do banner" htmlFor="g-banner">
          <div className={uiStyles.row}>
            <input id="g-banner" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => e.target.files?.[0] && onBanner(e.target.files[0])} />
            {g.bannerImage && (
              <Button size="sm" variant="ghost" icon="trash" onClick={() => set({ bannerImage: undefined })}>
                Remover
              </Button>
            )}
          </div>
          {g.bannerImage && <img src={g.bannerImage} alt="Banner atual" className={s.bannerPreview} />}
        </Field>
      </div>
      <div className={s.group}>
        <h3>Aparência</h3>
        <div className={s.fields}>
          <Field label="Tema" htmlFor="g-theme">
            <Select id="g-theme" value={g.theme} onChange={(e) => set({ theme: e.target.value as typeof g.theme })}>
              <option value="noite">Noite (carvão e dourado)</option>
              <option value="carmesim">Carmesim (vinho profundo)</option>
              <option value="pergaminho">Pergaminho (claro)</option>
            </Select>
          </Field>
          <Field label="Densidade visual" htmlFor="g-density">
            <Select id="g-density" value={g.density} onChange={(e) => set({ density: e.target.value as typeof g.density })}>
              <option value="compacta">Compacta</option>
              <option value="confortavel">Confortável</option>
              <option value="espacosa">Espaçosa</option>
            </Select>
          </Field>
          <Field label="Tamanho dos cards" htmlFor="g-cards">
            <Select id="g-cards" value={g.cardSize} onChange={(e) => set({ cardSize: e.target.value as typeof g.cardSize })}>
              <option value="pequeno">Pequeno</option>
              <option value="medio">Médio</option>
              <option value="grande">Grande</option>
            </Select>
          </Field>
        </div>
        <Checkbox label="Menu lateral recolhido" checked={g.sidebarCollapsed} onChange={(e) => set({ sidebarCollapsed: e.target.checked })} />
      </div>
      <div className={s.group}>
        <h3>Acessibilidade</h3>
        <Field label="Escala do texto" htmlFor="g-scale">
          <Range id="g-scale" value={g.fontScale} min={0.85} max={1.3} step={0.05} onChange={(v) => set({ fontScale: v })} format={(v) => `${Math.round(v * 100)}%`} />
        </Field>
        <Checkbox label="Reduzir animações" checked={g.reduceMotion} onChange={(e) => set({ reduceMotion: e.target.checked })} />
        <Checkbox label="Alto contraste" checked={g.highContrast} onChange={(e) => set({ highContrast: e.target.checked })} />
      </div>
    </>
  );
}

export function SearchSection() {
  const { settings, update } = useSettings();
  const v = settings.search;
  const set = (patch: Partial<typeof v>) => void update('search', patch);
  return (
    <>
      <Checkbox label="Buscar também no conteúdo dos assuntos (não só no título)" checked={v.searchInContent} onChange={(e) => set({ searchInContent: e.target.checked })} />
      <Checkbox label="Guardar histórico de pesquisa" checked={v.keepHistory} onChange={(e) => set({ keepHistory: e.target.checked })} />
      <Field label="Tamanho máximo do histórico" htmlFor="s-max">
        <TextInput id="s-max" type="number" min={0} max={100} value={v.maxHistory} onChange={(e) => set({ maxHistory: Number(e.target.value) })} style={{ maxWidth: 120 }} />
      </Field>
      <p className={uiStyles.muted}>{v.history.length} termo(s) no histórico.</p>
      <Button size="sm" icon="trash" disabled={!v.history.length} onClick={() => set({ history: [] })}>
        Limpar histórico de pesquisa
      </Button>
    </>
  );
}

export function FilesSection() {
  const { settings, update } = useSettings();
  const v = settings.files;
  const set = (patch: Partial<typeof v>) => void update('files', patch);
  return (
    <>
      <div className={s.group}>
        <h3>Importação</h3>
        <Checkbox label="Revisar arquivos antes de importar" checked={v.importReview} onChange={(e) => set({ importReview: e.target.checked })} />
        <Field label="Alertar sobre arquivos maiores que (MB)" htmlFor="f-large">
          <TextInput id="f-large" type="number" min={1} max={2000} value={v.largeFileWarningMB} onChange={(e) => set({ largeFileWarningMB: Number(e.target.value) })} style={{ maxWidth: 120 }} />
        </Field>
      </div>
      <div className={s.group}>
        <h3>Imagens</h3>
        <p className={uiStyles.muted}>Preferências usadas pela Biblioteca de Imagens (fase 8).</p>
        <Checkbox label="Oferecer compressão de imagens grandes (o original é sempre preservado)" checked={v.compressImages} onChange={(e) => set({ compressImages: e.target.checked })} />
        <Field label="Dimensão máxima das versões comprimidas (px)" htmlFor="f-dim">
          <TextInput id="f-dim" type="number" min={256} max={8192} value={v.maxImageDimension} onChange={(e) => set({ maxImageDimension: Number(e.target.value) })} style={{ maxWidth: 120 }} />
        </Field>
      </div>
      <div className={s.group}>
        <h3>Exportação</h3>
        <Checkbox label="Exportar JSON formatado (legível; arquivos maiores)" checked={v.exportPretty} onChange={(e) => set({ exportPretty: e.target.checked })} />
      </div>
    </>
  );
}

export function RulesSection() {
  const { settings, update } = useSettings();
  const v = settings.rules;
  const set = (patch: Partial<typeof v>) => void update('rules', patch);
  return (
    <>
      <Checkbox label="Mostrar referências junto ao conteúdo" checked={v.showReferences} onChange={(e) => set({ showReferences: e.target.checked })} />
      <Checkbox label="Identificar conteúdo oficial, personalizado e homebrew" checked={v.showOriginBadges} onChange={(e) => set({ showOriginBadges: e.target.checked })} />
      <Checkbox label="Índice lateral aberto por padrão" checked={v.tocOpen} onChange={(e) => set({ tocOpen: e.target.checked })} />
      <div className={s.fields}>
        <Field label="Editor padrão de assuntos" htmlFor="r-editor">
          <Select id="r-editor" value={v.defaultEditor} onChange={(e) => set({ defaultEditor: e.target.value as typeof v.defaultEditor })}>
            <option value="simples">Simples</option>
            <option value="estruturado">Estruturado</option>
          </Select>
        </Field>
        <Field label="Variáveis ausentes em fórmulas" htmlFor="r-missing" help="Como o motor de regras trata variáveis que não existem na ficha.">
          <Select id="r-missing" value={v.missingVariables} onChange={(e) => set({ missingVariables: e.target.value as typeof v.missingVariables })}>
            <option value="error">Sinalizar erro (recomendado)</option>
            <option value="zero">Considerar zero</option>
          </Select>
        </Field>
      </div>
    </>
  );
}

export function DocumentsSection() {
  const { settings, update } = useSettings();
  const v = settings.documents;
  const set = (patch: Partial<typeof v>) => void update('documents', patch);
  return (
    <>
      <p className={uiStyles.muted}>Preferências de leitura usadas pela Biblioteca Documental (fase 4) e pelos leitores.</p>
      <div className={s.fields}>
        <Field label="Tema de leitura" htmlFor="d-theme">
          <Select id="d-theme" value={v.readerTheme} onChange={(e) => set({ readerTheme: e.target.value as typeof v.readerTheme })}>
            <option value="escuro">Escuro</option>
            <option value="claro">Claro</option>
            <option value="sepia">Sépia</option>
          </Select>
        </Field>
        <Field label="Tamanho do texto" htmlFor="d-size">
          <Range id="d-size" value={v.fontSize} min={12} max={28} step={1} onChange={(x) => set({ fontSize: x })} format={(x) => `${x}px`} />
        </Field>
        <Field label="Espaçamento entre linhas" htmlFor="d-lh">
          <Range id="d-lh" value={v.lineHeight} min={1.2} max={2.2} step={0.05} onChange={(x) => set({ lineHeight: x })} format={(x) => x.toFixed(2)} />
        </Field>
      </div>
      <Checkbox label="Lembrar a última posição de leitura" checked={v.rememberPosition} onChange={(e) => set({ rememberPosition: e.target.checked })} />
    </>
  );
}
