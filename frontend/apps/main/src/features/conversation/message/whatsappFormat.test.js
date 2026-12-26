import { describe, expect, it } from 'vitest'
import { formatWhatsAppPreview, formatWhatsAppText, plainWhatsAppText } from './whatsappFormat'

describe('formatWhatsAppText', () => {
  it('applies bold, italic and strikethrough marks', () => {
    expect(formatWhatsAppText('*Comprovante de pagamento*')).toBe(
      '<strong>Comprovante de pagamento</strong>'
    )
    expect(formatWhatsAppText('Olá _Maria_, valor ~R$ 300~ R$ 250')).toBe(
      'Olá <em>Maria</em>, valor <s>R$ 300</s> R$ 250'
    )
  })

  it('nests different marks', () => {
    expect(formatWhatsAppText('*_atenção_*')).toBe('<strong><em>atenção</em></strong>')
    expect(formatWhatsAppText('_a *b* c_')).toBe('<em>a <strong>b</strong> c</em>')
  })

  it('leaves marks inside words, around spaces or across lines alone', () => {
    const plain = [
      'arquivo_final_2026.pdf',
      'nome_sobrenome@gmail.com',
      'R$ 1.000,00* sujeito a juros',
      '* item de lista',
      'isto * não * é negrito',
      '*começo\nfim*',
      '5*3*2'
    ]
    for (const text of plain) expect(formatWhatsAppText(text)).toBe(text.replace(/&/g, '&amp;'))
  })

  it('bolds the inner pair of doubled marks, as WhatsApp does', () => {
    expect(formatWhatsAppText('**duplo**')).toBe('*<strong>duplo</strong>*')
  })

  it('accepts punctuation around marks', () => {
    expect(formatWhatsAppText('(*Valor:* R$ 100).')).toBe('(<strong>Valor:</strong> R$ 100).')
  })

  it('escapes html before formatting', () => {
    expect(formatWhatsAppText('<b>x</b> & *"y"*')).toBe(
      '&lt;b&gt;x&lt;/b&gt; &amp; <strong>&quot;y&quot;</strong>'
    )
  })

  it('renders monospace blocks and inline code without formatting inside', () => {
    expect(formatWhatsAppText('```*a* _b_```')).toBe('<code class="wa-mono">*a* _b_</code>')
    expect(formatWhatsAppText('use `a_b_c` aqui')).toBe('use <code class="wa-code">a_b_c</code> aqui')
  })

  it('makes web links clickable and keeps their underscores', () => {
    expect(formatWhatsAppText('Boleto: https://x.com/a_b_c.')).toBe(
      'Boleto: <a href="https://x.com/a_b_c" target="_blank" rel="noopener noreferrer">https://x.com/a_b_c</a>.'
    )
    expect(formatWhatsAppText('*www.x.com*')).toBe(
      '<strong><a href="https://www.x.com" target="_blank" rel="noopener noreferrer">www.x.com</a></strong>'
    )
    expect(formatWhatsAppText('javascript:alert(1)')).toBe('javascript:alert(1)')
  })

  it('groups quoted lines into one block', () => {
    expect(formatWhatsAppText('> linha 1\n> *linha 2*\nresposta')).toBe(
      '<span class="wa-quote">linha 1\n<strong>linha 2</strong></span>resposta'
    )
    expect(formatWhatsAppText('>5 parcelas')).toBe('&gt;5 parcelas')
  })

  it('keeps line breaks', () => {
    expect(formatWhatsAppText('*Nome:* Ana\n*CPF:* 123')).toBe(
      '<strong>Nome:</strong> Ana\n<strong>CPF:</strong> 123'
    )
  })
})

describe('formatWhatsAppPreview', () => {
  it('writes the start of a message in one line, with its marks', () => {
    expect(formatWhatsAppPreview('*Ana*:\nsegue _o_ laudo')).toBe('<strong>Ana</strong>: segue <em>o</em> laudo')
    expect(formatWhatsAppPreview('```const a = 1```')).toBe('const a = 1')
    expect(formatWhatsAppPreview('')).toBe('')
    expect(formatWhatsAppPreview(undefined)).toBe('')
  })

  it('has nothing to click on and escapes the text', () => {
    expect(formatWhatsAppPreview('veja https://x.com/a?b=1&c=2')).toBe('veja https://x.com/a?b=1&amp;c=2')
    expect(formatWhatsAppPreview('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('stops at the length asked', () => {
    expect(formatWhatsAppPreview('abcdef', 3)).toBe('abc')
  })
})

describe('plainWhatsAppText', () => {
  it('is the whole message in one line, without its marks', () => {
    expect(plainWhatsAppText('*Ana*:\nsegue _o_ laudo & a guia <1>')).toBe('Ana: segue o laudo & a guia <1>')
    expect(plainWhatsAppText('a'.repeat(300))).toHaveLength(300)
    expect(plainWhatsAppText(null)).toBe('')
  })
})
