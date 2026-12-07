import { expect, test } from '@playwright/test';

const markdown = `# Grimório de Teste

A **bola de fogo** é uma magia fictícia.

## Segundo tópico

Outra menção à bola de fogo aqui.
`;

test('importa documentos com revisão, lê, busca e reconhece duplicatas', async ({ page }) => {
  await page.goto('./#/documentos');
  await expect(page.getByRole('heading', { name: 'Biblioteca Documental' })).toBeVisible();

  await page.getByRole('button', { name: /^Importar/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').first().setInputFiles([
    { name: 'grimorio.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown) },
    { name: 'anotacoes.txt', mimeType: 'text/plain', buffer: Buffer.from('Linha simples de texto.\n') },
    { name: 'falso.pdf', mimeType: 'application/pdf', buffer: Buffer.from('isto não é um PDF') },
  ]);
  // Revisão: o arquivo inválido é recusado, os outros dois são importados.
  const confirm = dialog.getByRole('button', { name: 'Importar 2 arquivo(s)' });
  await expect(confirm).toBeVisible();
  await confirm.click();
  await dialog.getByRole('button', { name: 'Concluir' }).click();

  await expect(page.getByText('grimorio').first()).toBeVisible();
  await expect(page.getByText('anotacoes').first()).toBeVisible();

  // Leitura e busca no conteúdo.
  await page.getByText('grimorio').first().click();
  await expect(page).toHaveURL(/#\/documentos\/[^/]+\/ler/);
  await expect(page.getByRole('heading', { name: 'Grimório de Teste' })).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Buscar no documento' });
  await search.fill('bola de fogo');
  await search.press('Enter');
  await expect(page.getByText('1/2')).toBeVisible();

  // Reimportar o mesmo arquivo: detectado como duplicata idêntica.
  await page.goto('./#/documentos');
  await page.getByRole('button', { name: /^Importar/ }).first().click();
  await dialog.locator('input[type=file]').first().setInputFiles([{ name: 'grimorio.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown) }]);
  await expect(dialog.getByText(/idêntic/i).first()).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Importar 0 arquivo(s)' })).toBeDisabled();
});
