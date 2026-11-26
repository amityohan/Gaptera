import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressBar } from '../components/ui/ProgressBar';

describe('ProgressBar', () => {
  it('renders a native progressbar with label and formatted percentage', () => {
    render(<ProgressBar value={72} label="Consensus mastery" />);

    const progress = screen.getByRole('progressbar', { name: 'Consensus mastery' });
    expect(progress).toHaveAttribute('value', '72');
    expect(progress).toHaveAttribute('max', '100');
    expect(screen.getByText('72%')).toBeInTheDocument();
  });

  it('clamps out-of-range values between 0 and 100', () => {
    const { rerender } = render(<ProgressBar value={-15} label="Low clamp" />);
    expect(screen.getByRole('progressbar', { name: 'Low clamp' })).toHaveAttribute(
      'value',
      '0',
    );
    expect(screen.getByText('0%')).toBeInTheDocument();

    rerender(<ProgressBar value={140} label="High clamp" />);
    expect(screen.getByRole('progressbar', { name: 'High clamp' })).toHaveAttribute(
      'value',
      '100',
    );
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('hides percentage readout when showValue is false', () => {
    render(<ProgressBar value={50} label="Hidden value" showValue={false} />);

    expect(screen.getByRole('progressbar', { name: 'Hidden value' })).toBeInTheDocument();
    expect(screen.queryByText('50%')).not.toBeInTheDocument();
  });
});
