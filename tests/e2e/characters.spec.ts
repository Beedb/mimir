import { expect, test } from '@playwright/test';
import { characterTestPackage } from '../fixtures/character-package';

test('cria um personagem guiado pelo pacote, consulta a ficha, rola, sofre dano e desfaz', async ({ page }) => {
  // Instala o pacote fictício de fichas.
  await page.goto('./#/pacotes');
  await page.getByRole('button', { name: 'Importar', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'teste-fichas.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(characterTestPackage())),
  });
  await dialog.getByRole('button', { name: 'Instalar pacote' }).click();
  await expect(page.getByRole('heading', { name: 'Pacote de Teste de Fichas', level: 1 })).toBeVisible();

  // Criador.
  await page.goto('./#/personagens/novo');
  await page.getByLabel('Nome do personagem').fill('Herói de Teste');
  await page.getByRole('button', { name: /Próximo: Raça/ }).click();
  await page.getByRole('option', { name: /Povo Teste/ }).click();
  await expect(page.getByText('FOR +1')).toBeVisible();
  await page.getByRole('button', { name: /Próximo: Classe/ }).click();
  await page.getByRole('option', { name: /Guardião/ }).click();
  await page.getByRole('button', { name: /Próximo: Atributos/ }).click();
  await page.getByLabel('Força (base)').selectOption('2');
  await page.getByLabel('Destreza (base)').selectOption('1');
  await page.getByLabel('Constituição (base)').selectOption('2');
  await expect(page.getByText('5 / 5')).toBeVisible();
  await page.getByRole('button', { name: '9 Revisão' }).click();
  await expect(page.getByText('Nenhum problema encontrado.')).toBeVisible();
  await page.getByRole('button', { name: 'Criar personagem' }).click();

  // Ficha.
  await expect(page).toHaveURL(/#\/personagens\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'Herói de Teste' })).toBeVisible();
  await expect(page.getByLabel('Pontos de Vida: 13 de 13')).toBeVisible();
  await expect(page.getByLabel('Pontos de Mana: 2 de 2')).toBeVisible();

  // Rolagem de perícia (Briga treinada: +5).
  await page.getByTitle('Rolar Briga').click();
  const rolls = page.getByRole('complementary', { name: 'Rolagens' });
  await expect(rolls.getByText('Briga')).toBeVisible();

  // Dano e desfazer pelo histórico.
  await page.getByLabel('Quantidade de Pontos de Vida').fill('4');
  await page.getByRole('button', { name: 'Dano', exact: true }).click();
  await expect(page.getByLabel('Pontos de Vida: 9 de 13')).toBeVisible();
  await page.getByRole('button', { name: 'Histórico' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Desfazer' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByLabel('Pontos de Vida: 13 de 13')).toBeVisible();

  // Subir de nível com escolha de poder da progressão.
  await page.getByRole('button', { name: 'Subir de nível' }).click();
  const lv = page.getByRole('dialog');
  await lv.getByLabel('Poder de guardião').selectOption({ label: 'Aumento Teste' });
  await lv.getByLabel('Atributo aumentado').selectOption({ label: 'Força' });
  await lv.getByRole('button', { name: 'Subir de nível' }).click();
  await expect(page.getByText('Aumento Teste (FOR)').first()).toBeVisible();
  await expect(page.getByTitle('Rolar Força')).toContainText('+4');

  // Situação ligável: poder com bônus situacional vira botão na ficha.
  await page.getByRole('button', { name: 'Poder do pacote' }).click();
  await page.getByRole('dialog').getByRole('option', { name: /Furor Teste/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Adicionar' }).click();
  const furor = page.getByRole('group', { name: 'Situações' }).getByRole('button', { name: 'Furor', exact: true });
  await expect(furor).toHaveAttribute('aria-pressed', 'false');
  await furor.click();
  await expect(furor).toHaveAttribute('aria-pressed', 'true');

  // Ataque desarmado declarado pelo pacote aparece sem arma no inventário.
  await expect(page.getByRole('cell', { name: 'Soco Teste' })).toBeVisible();

  // CD: a classe do pacote oferece dois atributos-chave; a escolha fica salva na ficha.
  await expect(page.getByText('CD dos efeitos')).toBeVisible();
  const chave = page.getByLabel('Atributo-chave de Guardião');
  await expect(chave).toHaveValue('sab');
  await chave.selectOption({ label: 'Carisma' });
  await expect(chave).toHaveValue('car');

  // Escolha permanente da classe: Escudo fixa o atributo-chave e dá deslocamento de voo; o teste de manobra aparece.
  await expect(page.getByText('Teste de manobra')).toBeVisible();
  await page.getByLabel('Estilo', { exact: true }).selectOption({ label: 'Escudo' });
  await expect(page.getByLabel('Atributo-chave de Guardião')).toBeHidden();
  await expect(page.getByLabel('Deslocamentos especiais').getByText('Voo 9m')).toBeVisible();

  // Uso de habilidade com PM: o botão mostra o custo e a intensidade muda a rolagem.
  await page.getByRole('button', { name: 'Aumentar Cura Teste' }).click();
  await expect(page.getByText('Cura Teste — 2d8+2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Usar Cura Teste (2 PM)' })).toBeVisible();

  // Dano sofrido: com Escudo, RD 2 + fogo 5 e Evasão Aprimorada; 20 de fogo, falhou em Reflexos → 10 − 7 = 3.
  await page.getByLabel('Quantidade de Pontos de Vida').fill('20');
  await page.getByLabel('Tipo de dano').selectOption('fogo');
  await page.getByLabel('Teste de resistência').selectOption('reflexosFalhou');
  await expect(page.getByLabel('Dano a sofrer')).toHaveText('Sofre 3');

  // Contra o alvo: Defesa e RD do alvo; o ataque mostra acerto/erro e o dano depois da RD.
  await page.getByRole('button', { name: 'Contra o alvo' }).click();
  await page.getByLabel('Defesa de Alvo 1').fill('12');
  await page.getByLabel('RD de Alvo 1').fill('1');
  await page.getByRole('button', { name: 'Rolagens', exact: true }).click(); // fecha o painel (no celular ele cobre a tabela)
  await page.getByRole('button', { name: 'Atacar o alvo com Soco Teste' }).click();
  await expect(page.getByRole('status', { name: 'Resultado contra o alvo' })).toContainText('Alvo 1 (Defesa 12');

  // Uso que liga um bônus: gasta o PM e liga a situação.
  await page.getByRole('button', { name: 'Poder do pacote' }).click();
  await page.getByRole('dialog').getByRole('option', { name: /Tática Teste/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Adicionar' }).click();
  await page.getByRole('button', { name: 'Usar Disparo Teste (1 PM)' }).click();
  await expect(page.getByRole('group', { name: 'Situações' }).getByRole('button', { name: 'Ímpeto Teste', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Lista de personagens.
  await page.goto('./#/personagens');
  await expect(page.getByText('Herói de Teste')).toBeVisible();
});
