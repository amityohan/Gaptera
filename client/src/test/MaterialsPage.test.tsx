import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaterialsPage } from '../pages/MaterialsPage';
import { ApiError } from '../services/api';
import * as materialService from '../services/material.service';
import type { PublicMaterial } from '../types/material';
import { renderWithRouter } from './renderWithRouter';

function makeMaterial(overrides: Partial<PublicMaterial> = {}): PublicMaterial {
  return {
    id: 'mat-1',
    originalFileName: 'neural-networks.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 2048,
    status: 'uploaded',
    pageCount: null,
    pagesWithText: null,
    characterCount: null,
    hasExtractableText: null,
    extractedAt: null,
    processingErrorCode: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('MaterialsPage library experience', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows loading state and then renders materials with metadata and status badges', async () => {
    let resolveList!: (value: { materials: PublicMaterial[] }) => void;
    vi.spyOn(materialService, 'listMaterials').mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );

    renderWithRouter(<MaterialsPage />, { route: '/materials' });

    expect(
      screen.getByRole('heading', { level: 1, name: 'My Materials' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Loading your study materials…'),
    ).toBeInTheDocument();

    resolveList({
      materials: [
        makeMaterial({
          id: 'mat-1',
          originalFileName: 'systems-notes.pdf',
          sizeBytes: 1536,
          status: 'uploaded',
        }),
        makeMaterial({
          id: 'mat-2',
          originalFileName: 'algorithms.pdf',
          sizeBytes: 4096,
          status: 'processing',
        }),
        makeMaterial({
          id: 'mat-3',
          originalFileName: 'calculus.pdf',
          sizeBytes: 2_097_152,
          status: 'ready',
          pageCount: 12,
          hasExtractableText: true,
        }),
        makeMaterial({
          id: 'mat-4',
          originalFileName: 'locked.pdf',
          status: 'failed',
          processingErrorCode: 'PASSWORD_PROTECTED',
        }),
      ],
    });

    expect(await screen.findByText('systems-notes.pdf')).toBeInTheDocument();
    expect(screen.getByText('4 materials')).toBeInTheDocument();
    expect(screen.getByText('Uploaded')).toBeInTheDocument();
    expect(screen.getByText('Processing')).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('1.5 KB')).toBeInTheDocument();
    expect(screen.getByText('2 MB')).toBeInTheDocument();
    expect(screen.getByText('12 pages ready for study')).toBeInTheDocument();
    expect(
      screen.getByText(
        'This PDF is password-protected and cannot currently be processed.',
      ),
    ).toBeInTheDocument();
  });

  it('renders empty state when no materials exist', async () => {
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [],
    });

    renderWithRouter(<MaterialsPage />, { route: '/materials' });

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Your study library is empty',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Upload your first PDF' }),
    ).toBeInTheDocument();
  });

  it('renders error state and retries loading when requested', async () => {
    const user = userEvent.setup();
    const listSpy = vi
      .spyOn(materialService, 'listMaterials')
      .mockRejectedValueOnce(new ApiError('Server unavailable', 503))
      .mockResolvedValueOnce({
        materials: [makeMaterial({ originalFileName: 'recovered.pdf' })],
      });

    renderWithRouter(<MaterialsPage />, { route: '/materials' });

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Could not load your materials',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Server unavailable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('recovered.pdf')).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledTimes(2);
  });

  it('triggers binary PDF download and surfaces download errors cleanly', async () => {
    const user = userEvent.setup();
    const sample = makeMaterial({ id: 'mat-dl', originalFileName: 'biology.pdf' });
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [sample],
    });
    const downloadSpy = vi
      .spyOn(materialService, 'downloadMaterial')
      .mockResolvedValueOnce({
        fileName: 'biology.pdf',
        blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
      })
      .mockRejectedValueOnce(new ApiError('Material file not found', 404));

    renderWithRouter(<MaterialsPage />, { route: '/materials' });
    const downloadButton = await screen.findByRole('button', {
      name: 'Download biology.pdf',
    });

    await user.click(downloadButton);
    expect(downloadSpy).toHaveBeenCalledWith('mat-dl', 'biology.pdf');

    await user.click(downloadButton);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Material file not found');
  });

  it('requires delete confirmation, supports cancellation, updates library on delete, and displays deletion failures', async () => {
    const user = userEvent.setup();
    const matA = makeMaterial({ id: 'mat-a', originalFileName: 'linear-algebra.pdf' });
    const matB = makeMaterial({ id: 'mat-b', originalFileName: 'thermodynamics.pdf' });
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [matA, matB],
    });
    const deleteSpy = vi
      .spyOn(materialService, 'deleteMaterial')
      .mockRejectedValueOnce(new ApiError('Failed to delete material', 500))
      .mockResolvedValueOnce({ message: 'Material deleted' });

    renderWithRouter(<MaterialsPage />, { route: '/materials' });
    expect(await screen.findByText('linear-algebra.pdf')).toBeInTheDocument();

    // Open confirmation dialog and cancel -> API is not called
    await user.click(
      screen.getByRole('button', { name: 'Delete linear-algebra.pdf' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Delete material?' });
    expect(within(dialog).getByText('linear-algebra.pdf')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(deleteSpy).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Re-open, fail once, verify error shown inside dialog, then confirm retry
    await user.click(
      screen.getByRole('button', { name: 'Delete linear-algebra.pdf' }),
    );
    const retryDialog = screen.getByRole('dialog', { name: 'Delete material?' });
    await user.click(
      within(retryDialog).getByRole('button', { name: 'Delete Material' }),
    );

    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(
      await within(retryDialog).findByText('Failed to delete material'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'linear-algebra.pdf' }),
    ).toBeInTheDocument();

    // Retry succeeds -> closes dialog and removes card
    await user.click(
      within(retryDialog).getByRole('button', { name: 'Delete Material' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('linear-algebra.pdf')).not.toBeInTheDocument();
    expect(screen.getByText('thermodynamics.pdf')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Deleted "linear-algebra.pdf".',
    );
  });
});
