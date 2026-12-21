import sharp from 'sharp'

export async function scanFixture() {
  const jpg = await sharp(Buffer.from('<svg width="1100" height="500" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/><g font-size="52" font-family="Arial" fill="black"><text x="55" y="110">Loan amount 500000</text><text x="55" y="225">Interest rate 12%</text><text x="55" y="345">Tenure 60 months</text></g></svg>')).jpeg().toBuffer()
  const ops='q 550 0 0 250 0 0 cm /Image1 Do Q'
  const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 550 250] /Resources << /XObject << /Image1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length '+ops.length+' >>\nstream\n'+ops+'\nendstream',
    '<< /Type /XObject /Subtype /Image /Width 1100 /Height 500 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpg.length+' >>\nstream\n'+jpg.toString('latin1')+'\nendstream']
  let pdf='%PDF-1.4\n', table='xref\n0 6\n0000000000 65535 f \n'
  objs.forEach((obj,i)=>{table+=String(pdf.length).padStart(10,'0')+' 00000 n \n';pdf+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'})
  return new Uint8Array(Buffer.from(pdf+table+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+pdf.length+'\n%%EOF','latin1'))
}
