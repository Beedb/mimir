import { expect, test } from '@playwright/test';
import { daggerheartTestPackage } from '../fixtures/daggerheart-package';

test('cria um personagem de Daggerheart com pacote fictício', async ({ page }) => {
  await page.goto('./#/pacotes');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'teste-dh.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(daggerheartTestPackage())) });
  await dialog.getByRole('button', { name: 'Instalar pacote' }).click();
  await expect(page.getByRole('heading', { name: 'Pacote de Teste DH', level: 1 })).toBeVisible();

  await page.goto('./#/personagens/novo');
  await expect(page.getByText('Novo personagem • Daggerheart')).toBeVisible();
  // Passos do livro: classe, herança, atributos, informações, equipamento, origem (nome), Experiências, cartas, vínculos, revisão.
  await page.getByRole('option', { name: /Vigia de Teste/ }).click();
  await page.getByLabel('Atalaia').check();
  await page.getByRole('button', { name: /Próximo: Herança/ }).click();
  await page.getByRole('option', { name: /Povo de Ensaio/ }).click();
  await page.getByLabel(/Ancestralidade mista/).check();
  await page.getByRole('listbox', { name: /segunda ancestralidade/i }).getByRole('option', { name: /Gente de Prova/ }).click();
  await page.getByLabel('Como o personagem se vê').fill('Povo-prova');
  await page.getByLabel(/Pele de Prova \(Gente de Prova\) e Olhar de Ensaio/).check();
  await page.getByRole('option', { name: /Vila de Ensaio/ }).click();
  await page.getByRole('button', { name: /Próximo: Atributos/ }).click();
  await page.getByLabel('Agilidade').selectOption('1');
  // +1 aparece duas vezes na distribuição: depois de usar as duas, some das outras escolhas.
  await page.getByLabel('Instinto').selectOption('1');
  await page.getByLabel('Conhecimento').selectOption('-1');
  await expect(page.getByLabel('Força').locator('option')).toHaveText(['—', '+0']);
  await page.getByRole('button', { name: /Próximo: Informações adicionais/ }).click();
  await page.getByRole('button', { name: /Próximo: Equipamento/ }).click();
  await page.getByLabel('Arma principal (1º patamar)').selectOption({ label: 'Cajado de ensaio — Instinto, d6+1 mág, Duas mãos' });
  await page.getByLabel('Armadura (1º patamar)').selectOption({ index: 1 });
  await page.getByRole('button', { name: /Próximo: Origem/ }).click();
  await page.getByLabel('Nome do personagem').fill('Vigia Teste');
  await page.getByRole('button', { name: /Próximo: Experiências/ }).click();
  await page.getByLabel('Experiência 1').fill('Sentinela');
  await page.getByRole('button', { name: '10 Revisão' }).click();
  await expect(page.getByText('Nenhum problema encontrado.')).toBeVisible();
  await page.getByRole('button', { name: 'Criar personagem' }).click();

  await expect(page.getByRole('heading', { name: 'Vigia Teste' })).toBeVisible();
  await expect(page.getByLabel('Pontos de Vida: 4 de 4')).toBeVisible();
  await expect(page.getByLabel('Esperança: 1 de 4')).toBeVisible();
  await expect(page.getByLabel('Pontos de Armadura: 2 de 2')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Atalaia' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pele de Prova' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Olhar de Ensaio' })).toBeVisible();
  await expect(page.getByLabel('Experiência', { exact: true })).toHaveValue('Sentinela');
  await page.getByTitle('Rolar Instinto').click();
  await expect(page.getByRole('complementary', { name: 'Rolagens' }).getByText('Teste de Instinto')).toBeVisible();

  // Subir de nível: conquista, dois avanços e a carta do nível, aplicados de uma vez.
  await page.getByRole('button', { name: 'Subir de nível' }).click();
  const lv = page.getByRole('dialog', { name: /Subir para o nível 2/ });
  await expect(lv.getByRole('button', { name: 'Subir de nível' })).toBeDisabled();
  await lv.getByLabel('Experiência nova').fill('Vigília');
  await lv.getByLabel('Mais vida de ensaio — espaço 1').check();
  await lv.getByLabel('Mais esquiva de ensaio — espaço 1').check();
  await lv.getByLabel('Carta nova').selectOption({ label: 'Muralha de Ensaio (Pedra, nível 2)' });
  await lv.getByRole('button', { name: 'Subir de nível' }).click();
  await expect(lv).toBeHidden();
  await expect(page.getByLabel('Pontos de Vida: 5 de 5')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Muralha de Ensaio' })).toBeVisible();

  // Cartas de domínio: mão e reserva, troca pagando PF, custo de Esperança e situação da carta.
  const cards = page.getByRole('region', { name: 'Cartas de domínio', exact: true });
  await expect(cards.getByText('Mão: 1/5 cartas ativas')).toBeVisible();
  await expect(cards.getByText('+1 Evasão')).toBeVisible();
  await page.getByRole('button', { name: 'Firme de ensaio' }).click();
  await expect(page.getByRole('button', { name: 'Firme de ensaio' })).toHaveAttribute('aria-pressed', 'true');
  const muralha = cards.getByRole('listitem').filter({ hasText: 'Muralha de Ensaio' });
  await muralha.getByRole('button', { name: 'Gastar 1 Esperança' }).click();
  await expect(page.getByLabel('Esperança: 0 de 4')).toBeVisible();
  await muralha.getByRole('button', { name: 'Para a reserva' }).click();
  await expect(cards.getByText('Mão: 0/5 cartas ativas')).toBeVisible();
  await cards.getByRole('list', { name: 'Reserva' }).getByRole('button', { name: 'Trocar agora (marcar 2 PF)' }).click();
  await expect(cards.getByText('Mão: 1/5 cartas ativas')).toBeVisible();
  await expect(page.getByLabel('Pontos de Fadiga: 1 de 3')).toBeVisible();
});
