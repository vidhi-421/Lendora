// ISO calendar dates in India. Re-anchor each month to the original due day.
export const indiaDay = (now=Date.now())=>new Date(now+19800000).toISOString().slice(0,10)
export function dueDates(first:string,count:number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(first) || !Number.isInteger(count) || count<1 || count>480) return []
  const [y,m,d]=first.split('-').map(Number)
  if (y<2000 || y>2200 || new Date(Date.UTC(y,m-1,d)).toISOString().slice(0,10)!==first) return []
  return Array.from({length:count},(_,i)=>{
    const last=new Date(Date.UTC(y,m+i,0)).getUTCDate()
    return new Date(Date.UTC(y,m+i-1,Math.min(last,d))).toISOString().slice(0,10)
  })
}
