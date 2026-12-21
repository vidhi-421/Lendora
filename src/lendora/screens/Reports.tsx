'use client'
import { ReportDetail } from './ReportDetail'
import { useState } from 'react';
import { FolderClock, ExternalLink, Trash2, Printer, Download, ArrowLeft, FileSearch, Activity, ShieldCheck, Scale, GraduationCap } from 'lucide-react';
import { useApp, type HistoryItem } from '../lib/store';
import { Card, Button, PageHeader, Empty, Modal, Notice, Table } from '../components/ui';
import { downloadCsv } from '../lib/finance';

const META = { decoder: ['Loan Cost Decoder', FileSearch], stress: ['Stress Test', Activity], buffer: ['Safety Buffer', ShieldCheck], compare: ['Compare Loans', Scale], education: ['Education Planner', GraduationCap] } as const;
const meta = (t: string) => META[t as keyof typeof META] ?? ['Calculation', FolderClock];
const when = (n: number) => new Date(n).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function Reports() {
  const { history, historyState, reloadHistory, remove, open, go, toast, mode } = useApp();
  const [del, setDel] = useState<HistoryItem | null>(null);
  const [view, setView] = useState<HistoryItem | null>(null);
  const exportAll = () => downloadCsv('lendora-reports.csv', [['Saved at', 'Tool', 'Title', 'Metric', 'Value'], ...history.flatMap(h => h.summary.map(([k, v]) => [new Date(h.createdAt).toISOString(), meta(h.tool)[0], h.title, k, v]))]);

  if(view)return <ReportDetail key={view.id} item={view} back={()=>setView(null)} edit={()=>open(view)}/>
  return (
    <div>
      <PageHeader title="Reports & History" desc="Calculations you’ve saved. Open one to keep editing, view a print-ready report, or export everything as CSV."
        actions={history.length > 0 && <Button variant="secondary" icon={Download} onClick={exportAll}>Export all CSV</Button>} />
      <div className="mb-6"><Notice>{mode === 'account' ? 'Reports are saved to your Lendora account and available whenever you sign in.' : 'Guest mode: reports are kept in this browser tab only and are cleared when you close it.'}</Notice></div>
      {historyState === 'loading' ? <Card><div className="space-y-3" aria-label="Loading reports">{[0, 1, 2].map(i => <div key={i} className="h-14 bg-cloud animate-pulse rounded" />)}</div></Card>
      : historyState === 'error' ? <Notice tone="bad">Couldn’t load your reports. <button className="underline font-medium" onClick={reloadHistory}>Retry</button></Notice>
      : history.length ? (
        <Card>
          <ul className="divide-y divide-line -my-3">
            {history.map(h => { const [tool, Icon] = meta(h.tool); return (
              <li key={h.id} className="py-4 flex flex-col md:flex-row md:items-center gap-4">
                <span className="w-10 h-10 rounded bg-ice text-teal grid place-items-center shrink-0"><Icon className="w-5 h-5" /></span>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-[15px] truncate">{h.title}</p>
                  <p className="text-xs text-slate">{tool} · {when(h.createdAt)}</p>
                  <p className="text-[12.5px] text-slate mt-1.5 flex flex-wrap gap-x-4 gap-y-1">{h.summary.slice(0, 4).map(([k, v]) => <span key={k}>{k}: <b className="text-ink font-medium">{v}</b></span>)}</p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <Button size="sm" variant="secondary" icon={Printer} onClick={() => setView(h)}>Report</Button>
                  <Button size="sm" variant="secondary" icon={ExternalLink} onClick={() => open(h)}>Open & edit</Button>
                  <Button size="sm" variant="danger" icon={Trash2} onClick={() => setDel(h)} aria-label={`Delete ${h.title}`}>Delete</Button>
                </div>
              </li>); })}
          </ul>
        </Card>
      ) : <Card><Empty icon={FolderClock} title="No saved calculations yet" desc="Use “Save to reports” on any tool’s results to keep it here." action={<Button onClick={() => go('decoder')}>Decode a loan</Button>} /></Card>}
      <Modal open={!!del} onClose={() => setDel(null)} title="Delete this calculation?" footer={<><Button variant="secondary" onClick={() => setDel(null)}>Cancel</Button><Button variant="danger" icon={Trash2} onClick={async () => { const d = del!; setDel(null); if (await remove(String(d.id))) toast('Calculation deleted.'); }}>Delete</Button></>}>
        “{del?.title}” will be removed from this session. This can’t be undone.
      </Modal>
    </div>
  );
}

