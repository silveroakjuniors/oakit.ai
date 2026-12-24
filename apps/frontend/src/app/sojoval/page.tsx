/**
 * /sojoval — SOJ × Oval Box Joint Venture ROI Calculator
 * Serves the standalone HTML tool at oakit.silveroakjuniors.in/sojoval
 */
export const metadata = {
  title: 'SOJ × Oval Box — Joint Venture ROI Calculator',
  description: 'Live ROI, investment and partner earnings calculator for the Silver Oak Juniors × Oval Box Chandapura joint venture.',
};

export default function SojOvalPage() {
  return (
    <iframe
      src="/sojoval.html"
      style={{ width: '100%', height: '100vh', border: 'none', display: 'block' }}
      title="SOJ × Oval Box Joint Venture Calculator"
    />
  );
}
