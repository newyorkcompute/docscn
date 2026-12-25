'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2, X } from 'lucide-react';
import { Button } from '@docscn/ui';
import { artifactTitleMaxLength } from '../lib/artifact-limits';

export function ArtifactSettingsDialog({
  artifactId,
  artifactTitle,
  onClose,
  onDeleted,
  onRenamed,
}: {
  artifactId: string;
  artifactTitle: string;
  onClose: () => void;
  onDeleted: () => void;
  onRenamed: () => void;
}) {
  const [title, setTitle] = useState(artifactTitle);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [pending, setPending] = useState<'rename' | 'delete' | undefined>();
  const [error, setError] = useState<string | undefined>();
  const trimmedTitle = title.trim();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function send(action: 'rename' | 'delete', init: RequestInit) {
    setPending(action);
    setError(undefined);

    try {
      const response = await fetch(`/api/artifacts/${artifactId}`, init);

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;

        setError(payload?.error ?? `Request failed with ${response.status}.`);
        return false;
      }

      return true;
    } catch {
      setError('Could not reach the server. Try again.');
      return false;
    } finally {
      setPending(undefined);
    }
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const renamed = await send('rename', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: trimmedTitle }),
    });

    if (renamed) {
      onRenamed();
      onClose();
    }
  }

  async function remove() {
    if (await send('delete', { method: 'DELETE' })) {
      onDeleted();
    }
  }

  // The dashboard's page layers would otherwise put the header on top.
  return createPortal(
    <div
      aria-labelledby="artifact-settings-title"
      aria-modal="true"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 px-4 backdrop-blur-sm"
      role="dialog"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section className="w-full max-w-[480px] overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-2xl shadow-black/25">
        <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-5">
          <h2
            className="font-display text-2xl font-semibold tracking-tight"
            id="artifact-settings-title"
          >
            Artifact settings
          </h2>
          <Button
            aria-label="Close artifact settings"
            className="h-9 w-9 rounded-full px-0"
            type="button"
            variant="ghost"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-6 px-6 py-5">
          {error ? (
            <p
              className="rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <form onSubmit={rename}>
            <label
              className="text-sm font-medium"
              htmlFor="artifact-settings-name"
            >
              Name
            </label>
            <div className="mt-2 flex gap-3">
              <input
                autoFocus
                className="h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                id="artifact-settings-name"
                maxLength={artifactTitleMaxLength}
                value={title}
                onChange={(event) => setTitle(event.currentTarget.value)}
              />
              <Button
                disabled={
                  Boolean(pending) ||
                  !trimmedTitle ||
                  trimmedTitle === artifactTitle
                }
                type="submit"
              >
                {pending === 'rename' ? 'Saving...' : 'Rename'}
              </Button>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Links to this artifact keep working. The new name does not change
              text inside the page.
            </p>
          </form>

          <div className="border-t border-border pt-5">
            <p className="text-sm font-medium">Delete artifact</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              This removes every version, comment, and share. Its link stops
              working, and it cannot be undone.
            </p>
            <div className="mt-4 flex gap-3">
              {isConfirmingDelete ? (
                <>
                  <Button
                    className="bg-destructive text-white shadow-none hover:bg-destructive/90"
                    disabled={Boolean(pending)}
                    type="button"
                    onClick={remove}
                  >
                    {pending === 'delete' ? 'Deleting...' : 'Delete forever'}
                  </Button>
                  <Button
                    autoFocus
                    disabled={Boolean(pending)}
                    type="button"
                    variant="outline"
                    onClick={() => setIsConfirmingDelete(false)}
                  >
                    Keep it
                  </Button>
                </>
              ) : (
                <Button
                  className="text-destructive hover:text-destructive"
                  disabled={Boolean(pending)}
                  type="button"
                  variant="outline"
                  onClick={() => setIsConfirmingDelete(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  Delete...
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
