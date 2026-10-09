import { useEffect, useRef } from "react";
import { closeCurrentWindow } from "../collector/collectorWindows";
import { POPUP_AUTO_CLOSE_MS } from "./popup";
import "./main.css";

export function PopupWindow() {
  const closedRef = useRef(false);

  const close = () => {
    if (closedRef.current) return;
    closedRef.current = true;
    void closeCurrentWindow();
  };

  useEffect(() => {
    const timer = setTimeout(close, POPUP_AUTO_CLOSE_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <main className="popup-root" role="status">
      <img src="/icon.png" alt="" className="popup-icon" />
      <div className="popup-text">
        <strong>Mayhem game detected</strong>
        <span>Overlay is on — grades appear on your augment cards</span>
      </div>
      <button type="button" className="mw-button secondary popup-hide" onClick={close}>
        Hide
      </button>
    </main>
  );
}
