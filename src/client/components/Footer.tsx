import { RefreshCw } from "lucide-react";

interface FooterProps {
  busy: string;
}

export function Footer({
  busy
}: FooterProps) {
  if (!busy) return null;

  return (
    <footer className="app-footer">
      <div className="status-bar">
        <div className="status-item busy">
          <RefreshCw size={14} className="spin" />
          <span>{busy}...</span>
        </div>
      </div>
    </footer>
  );
}
