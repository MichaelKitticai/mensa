import { X } from 'lucide-react';

export default function SideDrawer({ open, title, onClose, children }) {
  return (
    <>
      <div className={`drawer-overlay${open ? ' visible' : ''}`} onClick={onClose} />
      <div className={`drawer-panel${open ? ' visible' : ''}`}>
        <div className="drawer-header">
          <h3>{title}</h3>
          <button className="drawer-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
      </div>
    </>
  );
}
