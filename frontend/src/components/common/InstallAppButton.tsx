import React, { useEffect, useState } from 'react';
import { IconDownload } from '../../icons';
import { Modal } from './Modal';
import {
  canPromptInstall,
  isIos,
  isRunningAsApp,
  promptInstall,
  subscribeInstallState,
} from '../../utils/pwa';

/**
 * "Download app" button. On Android, Chrome, Edge and other supporting
 * browsers it opens the real install dialog. Where the browser cannot be
 * asked (iPhone Safari, Firefox), it shows the manual steps instead.
 * Hidden once WorkPilot is already running as an installed app.
 */
export const InstallAppButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const [, forceRender] = useState(0);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => subscribeInstallState(() => forceRender((n) => n + 1)), []);

  if (isRunningAsApp()) return null;

  const handleClick = async () => {
    if (canPromptInstall()) {
      await promptInstall();
      return;
    }
    setShowHelp(true);
  };

  const ios = isIos();

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`ui-btn-secondary group h-11 whitespace-nowrap px-5 ${className}`}
      >
        <IconDownload
          className="h-4 w-4 text-[var(--ui-subtle)] transition-transform group-hover:translate-y-0.5"
          strokeWidth={1.75}
        />
        Download app
      </button>

      <Modal
        isOpen={showHelp}
        onClose={() => setShowHelp(false)}
        title="Install WorkPilot AI"
        subtitle="Add it to your home screen. It opens full screen like any other app."
        maxWidth="sm"
      >
        <ol className="space-y-3 text-sm leading-6 text-[var(--ui-muted)]">
          {ios ? (
            <>
              <li>
                <span className="font-medium text-[var(--ui-text)]">1.</span> Open this page in <span className="font-medium text-[var(--ui-text)]">Safari</span>.
              </li>
              <li>
                <span className="font-medium text-[var(--ui-text)]">2.</span> Tap the <span className="font-medium text-[var(--ui-text)]">Share</span> button (the square with an arrow).
              </li>
              <li>
                <span className="font-medium text-[var(--ui-text)]">3.</span> Choose <span className="font-medium text-[var(--ui-text)]">Add to Home Screen</span>, then <span className="font-medium text-[var(--ui-text)]">Add</span>.
              </li>
            </>
          ) : (
            <>
              <li>
                <span className="font-medium text-[var(--ui-text)]">1.</span> Open this page in <span className="font-medium text-[var(--ui-text)]">Chrome</span> or <span className="font-medium text-[var(--ui-text)]">Edge</span>.
              </li>
              <li>
                <span className="font-medium text-[var(--ui-text)]">2.</span> Open the browser menu (⋮ or ⋯).
              </li>
              <li>
                <span className="font-medium text-[var(--ui-text)]">3.</span> Choose <span className="font-medium text-[var(--ui-text)]">Install app</span> or <span className="font-medium text-[var(--ui-text)]">Add to Home screen</span>.
              </li>
            </>
          )}
        </ol>
      </Modal>
    </>
  );
};

export default InstallAppButton;
