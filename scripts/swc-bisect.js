const fs = require('fs');
const FILE = 'd:/Silveroak Juniors Enquiry/SOJ Curriculum/oakit/apps/frontend/src/app/franchise-admin/vendors/page.tsx';
const src = fs.readFileSync(FILE, 'utf8').replace(/^\uFEFF/, '');
const lines = src.replace(/\r/g, '').split('\n');

// find pw modal block by content (not char-matching the em-dash comment)
const startI = lines.findIndex(l => l.includes('{pwPreview && ('));
const endI = lines.findIndex((l, i) => i > startI && l.trim() === ')}');
console.log('modal at lines', startI + 1, '-', endI + 1);

// replacement block (clean ASCII)
const replacement = `      {/* Send PW Link - Email Preview Modal */}
      {pwPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold text-gray-900">Email Preview</h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  {pwPreview.mode === 'password_reset' ? 'Set-password link' : 'Activation invite'}{' '}
                  to {pwPreview.to} - sent with the Silver Oak Juniors template
                </p>
              </div>
              <button onClick={() => setPwPreview(null)} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-gray-100 text-gray-400">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </div>
            <div className="px-5 py-4 space-y-3 overflow-y-auto flex-1">
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">To</label>
                <div className="bg-gray-50 rounded-xl px-3 py-2 text-sm text-gray-800">{pwPreview.to}</div>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">Subject</label>
                <input value={pwPreview.subject} onChange={e => setPwPreview(p => p ? { ...p, subject: e.target.value } : p)} className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:border-gray-400"/>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1.5">Preview (branded template)</label>
                <div className="border border-gray-200 rounded-xl overflow-hidden bg-gray-50">
                  <iframe title="PW link email preview" srcDoc={pwPreview.html} className="w-full h-80 bg-white" sandbox=""/>
                </div>
                <p className="text-[10px] text-gray-400 mt-1">The link is single-use and expires in 7 days. The body always uses the branded Silver Oak Juniors template.</p>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-gray-100 flex gap-2 shrink-0">
              <button onClick={() => setPwPreview(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-600 font-semibold">Cancel</button>
              <button onClick={confirmSendLink} disabled={pwSending} className="flex-1 py-2.5 rounded-xl text-white text-sm font-bold disabled:opacity-50 bg-green-600">{pwSending ? 'Sending...' : 'Send Email'}</button>
            </div>
          </div>
        </div>
      )}`;

// replace lines [startI-1 .. endI] (0-based) with replacement
// (the line before startI is the comment line; find it)
const commentI = lines.findIndex((l, i) => i < startI && i >= startI - 2 && (l.includes('Send PW') || l.includes('Email Preview Modal')));
const replaceFrom = commentI >= 0 ? commentI : startI;
const result = [...lines.slice(0, replaceFrom), ...replacement.split('\n'), ...lines.slice(endI + 1)];
fs.writeFileSync(FILE, result.join('\n'), 'utf8');
console.log('written', result.length, 'lines');
