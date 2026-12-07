/**
 * Criação de pacotes próprios: vazio, a partir do modelo de estrutura do
 * sistema, extensão de um pacote existente ou cópia (duplicação).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getDb } from '@/core/database/db';
import { notify } from '@/core/notifications/notify';
import { getPackage, installPackage } from '@/core/packages/repository';
import { zId, type ContentOrigin } from '@/core/packages/schema';
import { createEmptyPackage, createExtension, duplicatePackage, slugify, uniqueId } from '@/core/packages/transform';
import { listSystems } from '@/systems/registry';
import { systemTemplatePackage } from '@/systems/templates';
import { Button, Dialog, Field, Select, TextArea, TextInput } from '@/shared/components/ui';

export type CreateMode = 'empty' | 'template' | 'extension' | 'duplicate';

export function CreatePackageDialog({
  open,
  onClose,
  initialMode = 'template',
  basePackageId,
  initialSystem = 'tormenta20',
}: {
  open: boolean;
  onClose: () => void;
  initialMode?: CreateMode;
  basePackageId?: string;
  initialSystem?: string;
}) {
  const packages = useLiveQuery(() => getDb().packages.toArray(), []) ?? [];
  const [mode, setMode] = useState<CreateMode>(initialMode);
  const [system, setSystem] = useState(initialSystem);
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [origin, setOrigin] = useState<ContentOrigin>('homebrew');
  const [description, setDescription] = useState('');
  const [base, setBase] = useState(basePackageId ?? '');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setBase(basePackageId ?? '');
      setSystem(initialSystem);
    }
  }, [open, initialMode, basePackageId, initialSystem]);

  const baseRec = packages.find((p) => p.id === base);
  useEffect(() => {
    if (baseRec && (mode === 'extension' || mode === 'duplicate')) setSystem(baseRec.system);
  }, [baseRec, mode]);

  const taken = packages.map((p) => p.id);
  const effectiveId = idTouched ? id : uniqueId(slugify(name || 'meu-pacote'), taken);
  const idError = !zId.safeParse(effectiveId).success
    ? 'Use letras minúsculas, números e hífens.'
    : taken.includes(effectiveId)
      ? 'Já existe um pacote com este id.'
      : null;
  const needsBase = mode === 'extension' || mode === 'duplicate';
  const canCreate = name.trim() && !idError && (!needsBase || baseRec) && !busy;

  const create = async () => {
    setBusy(true);
    try {
      let pkg;
      if (mode === 'empty') pkg = createEmptyPackage({ id: effectiveId, name: name.trim(), system, origin, description });
      else if (mode === 'template') pkg = { ...systemTemplatePackage(system, { id: effectiveId, name: name.trim(), origin }), ...(description ? { description } : {}) };
      else {
        const full = await getPackage(base);
        if (!full) throw new Error('Pacote base não encontrado.');
        pkg = mode === 'extension' ? createExtension(full, effectiveId, name.trim()) : duplicatePackage(full, effectiveId, name.trim());
        if (mode === 'extension') pkg.origin = origin;
        if (description) pkg.description = description;
      }
      await installPackage(pkg, mode === 'extension' ? 'extension' : mode === 'duplicate' ? 'duplicate' : 'created', 'Pacote criado no Mímir');
      notify.success(`Pacote criado: ${pkg.name}`);
      onClose();
      setName('');
      setIdTouched(false);
      setDescription('');
      navigate(`/pacotes/${encodeURIComponent(pkg.id)}`);
    } catch (e) {
      notify.error('Não foi possível criar o pacote', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Criar pacote"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon="plus" disabled={!canCreate} onClick={() => void create()}>
            Criar
          </Button>
        </>
      }
    >
      <Field label="Ponto de partida" htmlFor="pkg-mode">
        <Select id="pkg-mode" value={mode} onChange={(e) => setMode(e.target.value as CreateMode)}>
          <option value="template">Modelo de estrutura do sistema (categorias prontas, sem conteúdo)</option>
          <option value="empty">Pacote vazio</option>
          <option value="extension">Extensão de um pacote (personalizar sem alterar o original)</option>
          <option value="duplicate">Cópia independente de um pacote</option>
        </Select>
      </Field>
      {needsBase ? (
        <Field label="Pacote base" htmlFor="pkg-base">
          <Select id="pkg-base" value={base} onChange={(e) => setBase(e.target.value)}>
            <option value="">Selecione…</option>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (v{p.version})
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <Field label="Sistema" htmlFor="pkg-system">
          <Select id="pkg-system" value={system} onChange={(e) => setSystem(e.target.value)}>
            {listSystems().map((sys) => (
              <option key={sys.id} value={sys.id}>
                {sys.name}
                {sys.status === 'planejado' ? ' — adaptador pendente' : ''}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Nome" htmlFor="pkg-name">
        <TextInput id="pkg-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Minhas regras da casa" maxLength={200} />
      </Field>
      <Field label="Identificador" htmlFor="pkg-id" help="Único e permanente. Usado para atualizações e referências." error={name || idTouched ? idError : null}>
        <TextInput
          id="pkg-id"
          mono
          value={effectiveId}
          onChange={(e) => {
            setIdTouched(true);
            setId(e.target.value);
          }}
        />
      </Field>
      {mode !== 'duplicate' && (
        <Field label="Tipo de conteúdo" htmlFor="pkg-origin" help="Pacotes oficiais criados aqui ficam em modo de autoria (editáveis) até você encerrar a autoria; importados são somente leitura.">
          <Select id="pkg-origin" value={origin} onChange={(e) => setOrigin(e.target.value as ContentOrigin)}>
            <option value="homebrew">Homebrew</option>
            <option value="custom">Personalizado</option>
            <option value="official">Oficial (transcrição de material publicado — editável no modo de autoria)</option>
          </Select>
        </Field>
      )}
      <Field label="Descrição" htmlFor="pkg-desc">
        <TextArea id="pkg-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={5000} />
      </Field>
    </Dialog>
  );
}
