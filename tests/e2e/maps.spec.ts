import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const png = readFileSync(new URL('../fixtures/mapa-teste.png', import.meta.url));

test('importa imagem, detecta duplicata, cria mapa com marcador e visão dos jogadores', async ({ page }) => {
  await page.goto('./#/imagens');
  await page.getByRole('button', { name: 'Importar imagens' }).first().click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Pasta').fill('Mapas/Teste');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'vale.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('button', { name: 'Abrir vale' })).toBeVisible();

  await page.getByRole('button', { name: 'Importar imagens' }).first().click();
  dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'copia.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByText(/Já estavam na biblioteca/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).last().click();

  await page.getByRole('button', { name: 'Abrir vale' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Girar à direita' }).click();
  await dialog.getByLabel('Tags').fill('mapa, floresta');
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await dialog.getByRole('button', { name: 'Criar mapa' }).click();

  dialog = page.getByRole('dialog', { name: 'Novo mapa' });
  await expect(dialog.getByLabel('Nome')).toHaveValue('vale');
  await dialog.getByLabel('Nome').fill('Vale Teste');
  await dialog.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vale Teste' })).toBeVisible();

  await page.getByRole('button', { name: 'Editar marcadores' }).click();
  const viewer = page.getByRole('application');
  const box = (await viewer.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Marcador 1');
  await page.getByLabel('Nome', { exact: true }).fill('Torre');
  await page.getByLabel('Nome', { exact: true }).blur();
  await page.getByLabel('Visibilidade', { exact: true }).selectOption('mestre');
  await expect(page.getByRole('button', { name: 'Marcador Torre' })).toBeVisible();

  await page.getByLabel('Visão').selectOption('jogadores');
  await expect(page.getByRole('button', { name: 'Marcador Torre' })).toHaveCount(0);
  await page.getByLabel('Visão').selectOption('mestre');
  await expect(page.getByRole('button', { name: 'Marcador Torre' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Marcador Torre' })).toBeVisible();
});
