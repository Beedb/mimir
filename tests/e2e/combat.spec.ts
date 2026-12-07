import { expect, test } from '@playwright/test';

test('cria um combate, adiciona avulsos e passa turnos', async ({ page }) => {
  await page.goto('./#/combate?novo=1');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Combate E2E');
  await dialog.getByLabel('Ordem dos turnos').selectOption('livre');
  await dialog.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Combate E2E' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar combatentes' }).click();
  const add = page.getByRole('dialog');
  await add.getByRole('tab', { name: 'Avulso' }).click();
  await add.getByLabel('Nome').fill('Lobo');
  await add.getByLabel('Quantidade').fill('2');
  await add.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await add.getByRole('button', { name: 'Fechar', exact: true }).last().click();

  await expect(page.getByText('Lobo 1').first()).toBeVisible();
  await page.getByRole('button', { name: 'Começar' }).click();
  await expect(page.getByText('Rodada 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Próximo turno' }).click();
  await page.getByRole('button', { name: 'Próximo turno' }).click();
  await expect(page.getByText('Rodada 2', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Rodada 2', { exact: true })).toBeVisible();
});
