import { Scale, ShieldAlert } from "lucide-react";

export function LegalDisclaimer() {
  return (
    <div className="legal-disclaimer">
      <div className="disclaimer-header">
        <ShieldAlert size={14} />
        <span>Legal & Research Disclaimer</span>
      </div>
      <p>
        Research Workbench is a local-first analysis tool. AI-generated explanations and artifacts are 
        grounded in your notebook sources but may contain errors or hallucinated synthesis. 
        Always verify critical claims against primary source passages.
      </p>
      <div className="disclaimer-footer">
        <Scale size={12} />
        <span>Use of this tool is subject to your configured provider terms.</span>
      </div>
    </div>
  );
}
