/* Keyboard shortcuts guide modal for power users. */
import { useEffect } from "react";
import { Modal } from "./ui";

interface ShortcutGroup {
  name: string;
  items: { keys: string[]; description: string }[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    name: "General & Mission Control",
    items: [
      { keys: ["⌘", "K"], description: "Open Command Palette / Quick Search" },
      { keys: ["Ctrl", "K"], description: "Open Command Palette (Windows/Linux)" },
      { keys: ["⌘", "B"], description: "Collapse / expand navigation sidebar" },
      { keys: ["?"], description: "Show this keyboard shortcuts guide" },
      { keys: ["Esc"], description: "Close modal, drawer, or search palette" },
    ],
  },
  {
    name: "Quick Navigation (Press G, then key)",
    items: [
      { keys: ["G", "O"], description: "Go to Overview dashboard" },
      { keys: ["G", "M"], description: "Go to Live Map operations" },
      { keys: ["G", "A"], description: "Go to Forests & assets catalogue" },
      { keys: ["G", "L"], description: "Go to Alerts inbox" },
      { keys: ["G", "I"], description: "Go to Integrations" },
      { keys: ["G", "D"], description: "Go to Data sources & exports" },
      { keys: ["G", "S"], description: "Go to Settings" },
    ],
  },
  {
    name: "Live Operations Map",
    items: [
      { keys: ["F"], description: "Toggle fullscreen map display (Mission Control)" },
      { keys: ["+"], description: "Zoom in on map" },
      { keys: ["-"], description: "Zoom out on map" },
    ],
  },
];

export function ShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Keyboard Shortcuts"
      description="Power-user shortcuts for rapid navigation and mission-control monitoring."
    >
      <div className="shortcuts-grid">
        {SHORTCUT_GROUPS.map((g) => (
          <div key={g.name} className="shortcuts-section">
            <h4 className="shortcuts-heading">{g.name}</h4>
            <div className="shortcuts-list">
              {g.items.map((it, i) => (
                <div key={i} className="shortcut-row">
                  <span className="shortcut-desc">{it.description}</span>
                  <div className="shortcut-keys">
                    {it.keys.map((k, ki) => (
                      <kbd key={ki} className="kbd-chip">
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
