import { Scale, ShieldAlert } from "lucide-react";
import { DESK_DISCLAIMER } from "../../shared/deskContract";

export function LegalDisclaimer() {
  return (
    <div className="legal-disclaimer">
      <div className="disclaimer-header">
        <ShieldAlert size={14} />
        <span>Legal & Research Disclaimer</span>
      </div>
      <p>
        {DESK_DISCLAIMER} Research Workbench is a local-first analysis tool. Generated explanations may
        contain errors. Verify critical claims against the source passages.
      </p>
      <div className="disclaimer-footer">
        <Scale size={12} />
        <span>Use of this tool is subject to your configured provider terms.</span>
      </div>
    </div>
  );
}
