import { CopyCommandButton } from './copy-command-button';

/** Commands to run one after the other, each with a copy button. */
export function CommandSteps({
  steps,
}: {
  steps: { label: string; command: string }[];
}) {
  return (
    <ol className="border-t-2 border-foreground">
      {steps.map((step) => (
        <li
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border py-4"
          key={step.label}
        >
          <div className="min-w-0 flex-[1_1_18rem]">
            <p className="font-semibold">{step.label}</p>
            <code className="mt-1 block overflow-x-auto whitespace-nowrap font-mono text-sm text-muted-foreground">
              {step.command}
            </code>
          </div>
          <CopyCommandButton command={step.command} />
        </li>
      ))}
    </ol>
  );
}
