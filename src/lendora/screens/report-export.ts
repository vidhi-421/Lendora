// Local, paginated A4 export. Canvas keeps Indian currency and local script glyphs.
export async function downloadReport() {
  const root = document.querySelector<HTMLElement>('article.report')!
  const canvas = document.createElement('canvas')
  canvas.width = 1240
  canvas.height = 1754
  const c = canvas.getContext('2d')!
  const pages: string[] = []
  let y = 0
  const ink = '#263144',
    violet = '#64627d'
  function page() {
    if (y) pages.push(canvas.toDataURL('image/jpeg', 0.92).split(',')[1])
    c.fillStyle = 'white'
    c.fillRect(0, 0, 1240, 1754)
    c.fillStyle = ink
    c.fillRect(0, 0, 1240, 128)
    c.fillStyle = 'white'
    c.font = 'bold 44px Arial'
    c.fillText('Lendora', 76, 80)
    c.font = '22px Arial'
    c.fillText('FINANCIAL REPORT    /    ' + String(pages.length + 1).padStart(2, '0'), 838, 78)
    c.fillStyle = violet
    c.font = '21px Arial'
    c.fillText(
      'Private   ·   Estimates from saved inputs and scenarios. Verify terms with your lender.',
      76,
      1690,
    )
    y = 188
  }
  const space = (h: number) => {
    if (y + h > 1620) page()
  }
  function line(t: string, big = false) {
    const font = big ? 'bold 32px Arial' : '25px Arial'
    let row = ''
    function flush() {
      space(45)
      c.font = font
      c.fillStyle = big ? ink : violet
      c.fillText(row, 76, y, 1080)
      y += big ? 51 : 37
      row = ''
    }
    c.font = font
    for (const word of t.trim().split(/\s+/)) {
      if (row && c.measureText(row + word).width > 1080) flush()
      row += word + ' '
    }
    if (row) flush()
  }
  page()
  line(root.querySelector('.intro small')!.textContent!)
  line(root.querySelector('h1')!.textContent!, true)
  line(root.querySelector('.intro p')!.textContent!)
  for (const section of root.querySelectorAll<HTMLElement>('.metrics,.rc')) {
    space(240)
    y += 25
    c.fillStyle = '#d8c3b5'
    c.fillRect(76, y - 28, 1080, 2)
    y += 22
    line(section.querySelector('h2')?.textContent || 'Monthly allocation', true)
    for (const chart of section.querySelectorAll<SVGSVGElement>('.rw svg,.rp svg')) {
      const clone = chart.cloneNode(true) as SVGSVGElement
      clone.querySelectorAll('text').forEach((el) => {
        el.setAttribute('font-size', '13')
        el.setAttribute('fill', violet)
      })
      const image = new Image()
      image.src =
        'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(new XMLSerializer().serializeToString(clone))
      await image.decode()
      const w = chart.closest('.rw') ? 280 : 900,
        h = (w * clone.viewBox.baseVal.height) / clone.viewBox.baseVal.width
      space(h + 15)
      c.drawImage(image, (1240 - w) / 2, y - 16, w, h)
      y += h + 23
    }
    for (const el of section.querySelectorAll<HTMLElement>(
      ':scope.metrics>div,.rw button,.rp footer,:scope>p,details p,tr,select,.toggle [aria-pressed=true],label:has(input[type=range])',
    )) {
      if (el.closest('.scroll') && el.closest('details')) continue
      line(
        el instanceof HTMLSelectElement
          ? el.selectedOptions[0].text
          : el.tagName === 'TR'
            ? Array.from(el.children)
                .map((t) => t.textContent)
                .join('    /    ')
            : el.innerText.replaceAll('\n', '   '),
      )
    }
  }
  page()
  // Embed each JPEG as one XObject. Only generated numeric IDs and binary
  // image bytes enter the PDF stream, never user-provided PDF instructions.
  let pdf = '%PDF-1.4\n',
    offsets = [0]
  const obj = (body: string) => {
    offsets.push(pdf.length)
    pdf += offsets.length - 1 + ' 0 obj\n' + body + '\nendobj\n'
  }
  obj('<< /Type /Catalog /Pages 2 0 R >>')
  obj(
    '<< /Type /Pages /Count ' +
      pages.length +
      ' /Kids [' +
      pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ') +
      '] >>',
  )
  for (const jpeg of pages) {
    const n = offsets.length,
      bytes = atob(jpeg),
      draw = 'q 595 0 0 842 0 0 cm /Img Do Q'
    obj(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Img ' +
        (n + 1) +
        ' 0 R >> >> /Contents ' +
        (n + 2) +
        ' 0 R >>',
    )
    obj(
      '<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
        bytes.length +
        ' >>\nstream\n' +
        bytes +
        '\nendstream',
    )
    obj('<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream')
  }
  const start = pdf.length
  pdf +=
    'xref\n0 ' +
    offsets.length +
    '\n0000000000 65535 f \n' +
    offsets
      .slice(1)
      .map((o) => String(o).padStart(10, '0') + ' 00000 n \n')
      .join('') +
    'trailer\n<< /Size ' +
    offsets.length +
    ' /Root 1 0 R >>\nstartxref\n' +
    start +
    '\n%%EOF'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([Uint8Array.from(pdf, (ch) => ch.charCodeAt(0))], { type: 'application/pdf' }),
  )
  a.download = 'Lendora-report.pdf'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
