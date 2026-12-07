import { expect, test } from '@playwright/test';

test('carrega o painel e navega para o armário', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.goto('./#/pacotes');
  await expect(page.getByRole('heading', { name: 'Pacotes' })).toBeVisible();
  await expect(page.getByText('O armário está vazio')).toBeVisible();
});

test('módulo planejado mostra o aviso de construção', async ({ page }) => {
  await page.goto('./#/combate');
  await expect(page.getByText(/Fase 7/).first()).toBeVisible();
});

test('cria um pacote pelo modelo T20 e ele persiste após recarregar', async ({ page }) => {
  await page.goto('./#/pacotes');
  await page.getByRole('button', { name: 'Criar pacote a partir do modelo T20' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Pacote E2E');
  await dialog.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(page).toHaveURL(/#\/pacotes\/pacote-e2e/);
  await expect(page.getByRole('heading', { name: 'Pacote E2E' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pacote E2E' })).toBeVisible();

  await page.goto('./#/regras/tormenta20');
  await expect(page.getByText('Construção de Personagem').first()).toBeVisible();
});

test('rota inexistente mostra página 404', async ({ page }) => {
  await page.goto('./#/nao-existe');
  await expect(page.getByText(/não encontrad/i).first()).toBeVisible();
});
