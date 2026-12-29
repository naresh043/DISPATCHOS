import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/shared/components/feedback/Alert';
import { Skeleton } from '@/shared/components/feedback/Skeleton';
import { Spinner } from '@/shared/components/feedback/Spinner';
import { Badge } from '@/shared/components/ui/Badge';
import { Button } from '@/shared/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/Card';
import { Dialog } from '@/shared/components/ui/Dialog';
import { Dropdown } from '@/shared/components/ui/Dropdown';
import { Input } from '@/shared/components/ui/Input';
import { Label } from '@/shared/components/ui/Label';
import { pushToast } from '@/shared/notifications/toastSlice';
import { renderWithProviders } from './test-utils';

function DialogHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <Button onClick={() => setOpen(true)}>Open Modal</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Confirm Dispatch"
        description="Verify dialog accessibility"
      >
        <p>Modal content body</p>
      </Dialog>
    </div>
  );
}

function ToastHarness() {
  const dispatch = useAppDispatch();
  return (
    <Button
      onClick={() =>
        dispatch(
          pushToast({
            id: 'toast-1',
            title: 'Saved Settings',
            description: 'Preferences updated.',
            variant: 'success',
            durationMs: 0,
          })
        )
      }
    >
      Trigger Toast
    </Button>
  );
}

describe('Reusable UI & Feedback Primitives', () => {
  it('renders Button loading state, Input error attributes, Label, Card, Badge, Spinner, and Skeleton', () => {
    renderWithProviders(
      <Card>
        <CardHeader>
          <CardTitle>Job Details</CardTitle>
          <Badge variant="success">Active</Badge>
        </CardHeader>
        <CardContent>
          <Label htmlFor="job-id" required>
            Job ID
          </Label>
          <Input id="job-id" hasError placeholder="DSP-100" />
          <Button isLoading>Save</Button>
          <Spinner label="Syncing" />
          <Skeleton data-testid="skeleton-box" className="h-4 w-12" />
        </CardContent>
      </Card>
    );

    const input = screen.getByLabelText(/Job ID/i);
    expect(input).toHaveAttribute('aria-invalid', 'true');

    const saveBtn = screen.getByRole('button', { name: /Save/i });
    expect(saveBtn).toBeDisabled();
    expect(saveBtn).toHaveAttribute('aria-busy', 'true');

    expect(screen.getByRole('status', { name: 'Syncing' })).toBeInTheDocument();
    expect(screen.getByTestId('skeleton-box')).toHaveAttribute('aria-hidden', 'true');
  });

  it('opens Dialog and closes via Escape key or close button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DialogHarness />);

    await user.click(screen.getByRole('button', { name: 'Open Modal' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('Confirm Dispatch')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open Modal' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('supports Dropdown keyboard navigation and item selection', async () => {
    const user = userEvent.setup();
    const onView = vi.fn();
    const onEdit = vi.fn();

    renderWithProviders(
      <Dropdown
        label="Actions"
        items={[
          { id: 'view', label: 'View', onSelect: onView },
          { id: 'edit', label: 'Edit', onSelect: onEdit },
        ]}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Actions' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu')).toBeInTheDocument();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'View' })).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('renders dismissible Alert and Redux ToastViewport', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();

    renderWithProviders(
      <div>
        <Alert variant="danger" title="Error" onDismiss={onDismiss}>
          Failed to save.
        </Alert>
        <ToastHarness />
      </div>
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Failed to save.');
    await user.click(screen.getByRole('button', { name: 'Dismiss alert' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Trigger Toast' }));
    expect(screen.getByText('Saved Settings')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Dismiss notification Saved Settings' })
    );
    expect(screen.queryByText('Saved Settings')).not.toBeInTheDocument();
  });
});
