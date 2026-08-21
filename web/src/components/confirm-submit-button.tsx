'use client';

// Wraps a plain submit button with a native confirm() gate. Lets a
// Server Component keep rendering the surrounding <form action={...}>
// as-is — only the button itself needs to be a client component.
export function ConfirmSubmitButton({
  confirmMessage,
  children,
  className,
  disabled,
}: {
  confirmMessage: string;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className={className}
      onClick={(e) => {
        if (!confirm(confirmMessage)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
