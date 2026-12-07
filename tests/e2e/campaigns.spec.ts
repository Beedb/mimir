import { expect, test } from '@playwright/test';

test('gerencia uma campanha: sessão, registro, preparação e NPC', async ({ page }) => {
  await page.goto('./#/campanhas');
  await page.getByRole('button', { name: 'Nova campanha' }).first().click();
  await page.getByLabel('Nome da campanha').fill('Crônicas de Teste');
  await page.getByRole('dialog').getByRole('button', { name: 'Criar campanha' }).click();
  await expect(page.getByRole('heading', { name: 'Crônicas de Teste' })).toBeVisible();

  // Registro (pista) na campanha.
  await page.getByRole('tab', { name: 'Pistas e missões' }).click();
  await page.getByLabel('Título').fill('Chave de bronze');
  await page.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText('Chave de bronze').first()).toBeVisible();

  // Sessão e preparação.
  await page.getByRole('tab', { name: 'Sessões' }).click();
  await page.getByRole('button', { name: 'Nova sessão' }).first().click();
  await expect(page).toHaveURL(/\/sessoes\//);
  await expect(page.getByRole('heading', { name: /#1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Preparar esta sessão' }).click();
  await expect(page).toHaveURL(/#\/mestre\/preparacoes\//);
  await page.getByLabel('Novo item: Agenda').fill('Apresentar o vilão');
  await page.getByLabel('Novo item: Agenda').press('Enter');
  await expect(page.getByText('Apresentar o vilão', { exact: true })).toBeVisible();

  // NPC da campanha.
  await page.goto('./#/campanhas');
  await page.getByRole('link', { name: /Crônicas de Teste/ }).first().click();
  await page.getByRole('tab', { name: 'NPCs' }).click();
  await page.getByRole('button', { name: 'Novo NPC' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Taverneira Fictícia');
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Taverneira Fictícia' })).toBeVisible();
  await page.getByRole('button', { name: 'Tornar ficha avançada' }).click();
  await expect(page.getByText('Ficha avançada').first()).toBeVisible();
});

test('ferramentas do mestre: dados, listas e gerador', async ({ page }) => {
  await page.goto('./#/mestre/dados');
  await page.getByLabel('Fórmula').fill('2d6+3');
  await page.locator('#conteudo').getByRole('button', { name: 'Rolar', exact: true }).click();
  await expect(page.locator('ol').getByText('2d6+3')).toBeVisible();

  await page.goto('./#/mestre/listas');
  await page.getByRole('button', { name: 'Nova lista' }).click();
  await page.getByLabel('Itens (0)').fill('Nome Único de Teste');
  await page.getByRole('button', { name: 'Salvar itens' }).click();
  await expect(page.getByText('1 itens')).toBeVisible();

  await page.goto('./#/mestre/geradores?g=nomes');
  await page.getByRole('button', { name: 'Gerar', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Nome Único de Teste/ })).toBeVisible();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.goto('./#/mestre/salvos');
  await expect(page.getByText('Nome Único de Teste').first()).toBeVisible();
});
