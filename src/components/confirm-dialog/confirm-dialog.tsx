"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";

import type { SaveResult } from "@/src/entities/rank/types";

import { Button } from "../ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";

type ConfirmDialogProps = {
  /** The button that opens the dialog. */
  trigger: React.ReactNode;
  title: string;
  /** Explains the effect before the user commits to it. */
  description: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<SaveResult>;
};

/** Asks before an action, stays open while it runs and shows its error. */
function ConfirmDialog({ trigger, title, description, confirmLabel, onConfirm }: ConfirmDialogProps) {
  const [open, setOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOpenChange = (next: boolean) => {
    if (isBusy)
      return;
    setError(null);
    setOpen(next);
  };

  const confirm = async () => {
    setIsBusy(true);
    setError(null);
    const result = await onConfirm();
    setIsBusy(false);
    if (result.ok)
      setOpen(false);
    else
      setError(result.error);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-[420px]">
        <div className="grid gap-5" aria-busy={isBusy}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription asChild>
              <div className="grid gap-2">{description}</div>
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter className="gap-3 border-t-2 border-dashed border-border pt-4">
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={isBusy}>Cancel</Button>
            </DialogClose>
            <Button type="button" onClick={confirm} disabled={isBusy}>
              {isBusy && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {isBusy ? "Working..." : confirmLabel}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default ConfirmDialog;
