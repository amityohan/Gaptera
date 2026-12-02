import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { MaterialDetailPage } from '../pages/MaterialDetailPage';
import { ApiError } from '../services/api';
import * as materialService from '../services/material.service';
import type { PublicMaterial } from '../types/material';
import { renderWithRouter } from './renderWithRouter';

function makeMaterial(overrides: Partial<PublicMaterial> = {}): PublicMaterial {
  return {
    id: 'mat-42',
    originalFileName: 'cognitive-science.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 3072,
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

function renderDetailRoute(route = '/materials/mat-42') {
  return renderWithRouter(
    <Routes>
      <Route path="/materials" element={<h1>My Materials</h1>} />
      <Route path="/materials/:id" element={<MaterialDetailPage />} />
    </Routes>,
    { route },
  );
}

describe('MaterialDetailPage and extraction workflow', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows loading state, renders uploaded metadata without auto-processing, and navigates back to /materials', async () => {
    const user = userEvent.setup();
    let resolveGet!: (value: { material: PublicMaterial }) => void;
    const getSpy = vi.spyOn(materialService, 'getMaterial').mockReturnValue(
      new Promise((resolve) => {
        resolveGet = resolve;
      }),
    );
    const processSpy = vi.spyOn(materialService, 'processMaterial');

    renderDetailRoute();

    expect(screen.getByText('Loading material details…')).toBeInTheDocument();

    resolveGet({
      material: makeMaterial({
        sizeBytes: 2048,
        status: 'uploaded',
      }),
    });

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'cognitive-science.pdf',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('PDF')).toBeInTheDocument();
    expect(screen.getByText('Uploaded', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('2 KB')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Extract Text' })).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledWith('mat-42');
    expect(processSpy).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole('link', { name: 'Back to My Materials' }),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'My Materials' }),
    ).toBeInTheDocument();
  });

  it('renders not-found state for missing/inaccessible materials and retryable errors for server failures', async () => {
    const user = userEvent.setup();
    vi.spyOn(materialService, 'getMaterial')
      .mockRejectedValueOnce(new ApiError('Material not found', 404))
      .mockRejectedValueOnce(new ApiError('Database unavailable', 503))
      .mockResolvedValueOnce({ material: makeMaterial() });

    const { unmount } = renderDetailRoute('/materials/missing-id');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Material not found',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Return to Library' }),
    ).toBeInTheDocument();
    unmount();

    renderDetailRoute('/materials/mat-42');
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Could not load material',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Database unavailable')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'cognitive-science.pdf',
      }),
    ).toBeInTheDocument();
  });

  it('navigates from a library MaterialCard to its details page', async () => {
    const user = userEvent.setup();
    const mat = makeMaterial({ id: 'mat-card-1', originalFileName: 'neurobiology.pdf' });
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [mat],
    });
    vi.spyOn(materialService, 'getMaterial').mockResolvedValue({
      material: mat,
    });

    renderWithRouter(<App />, { route: '/materials' });

    const link = await screen.findByRole('link', { name: 'neurobiology.pdf' });
    await user.click(link);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'neurobiology.pdf',
      }),
    ).toBeInTheDocument();
    expect(document.title).toBe('neurobiology.pdf | Gaptera');
  });

  it('initiates extraction on Extract Text, prevents duplicate clicks, refreshes metadata, and shows the text viewer', async () => {
    const user = userEvent.setup();
    const uploaded = makeMaterial({ status: 'uploaded' });
    const ready = makeMaterial({
      status: 'ready',
      pageCount: 2,
      pagesWithText: 2,
      characterCount: 38,
      hasExtractableText: true,
      extractedAt: '2026-12-01T11:00:00.000Z',
    });

    let resolveProcess!: (value: { material: PublicMaterial }) => void;
    const getSpy = vi
      .spyOn(materialService, 'getMaterial')
      .mockResolvedValueOnce({ material: uploaded })
      .mockResolvedValueOnce({ material: ready });
    const processSpy = vi
      .spyOn(materialService, 'processMaterial')
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveProcess = resolve;
          }),
      );
    vi.spyOn(materialService, 'getMaterialPages').mockResolvedValue({
      materialId: 'mat-42',
      status: 'ready',
      pages: [{ pageNumber: 1, text: 'Page one insights', characterCount: 17 }],
      pagination: {
        page: 1,
        limit: 1,
        totalItems: 2,
        totalPages: 2,
        hasNextPage: true,
        hasPreviousPage: false,
      },
    });

    renderDetailRoute();

    const extractBtn = await screen.findByRole('button', {
      name: 'Extract Text',
    });
    await user.click(extractBtn);

    const disabledBtn = screen.getByRole('button', { name: 'Extracting…' });
    expect(disabledBtn).toBeDisabled();
    await user.click(disabledBtn);
    expect(processSpy).toHaveBeenCalledTimes(1);

    resolveProcess({ material: ready });

    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Extracted Study Reader',
      }),
    ).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByText('2 of 2 pages with text')).toBeInTheDocument();
    expect(screen.getByText('38 characters')).toBeInTheDocument();
    expect(await screen.findByText('Page one insights')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Extract Text' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retry Extraction' }),
    ).not.toBeInTheDocument();
  });

  it('handles processing state and 409 conflicts gracefully by refreshing status', async () => {
    const user = userEvent.setup();
    const failed = makeMaterial({
      status: 'failed',
      processingErrorCode: 'PROCESSING_TIMEOUT',
    });
    const processing = makeMaterial({ status: 'processing' });
    const ready = makeMaterial({
      status: 'ready',
      pageCount: 1,
      pagesWithText: 1,
      characterCount: 12,
      hasExtractableText: true,
    });

    vi.spyOn(materialService, 'getMaterial')
      .mockResolvedValueOnce({ material: failed })
      .mockResolvedValueOnce({ material: processing })
      .mockResolvedValueOnce({ material: ready });

    const conflictSpy = vi
      .spyOn(materialService, 'processMaterial')
      .mockRejectedValueOnce(
        new ApiError('Material is already being processed', 409),
      );

    vi.spyOn(materialService, 'getMaterialPages').mockResolvedValue({
      materialId: 'mat-42',
      status: 'ready',
      pages: [{ pageNumber: 1, text: 'Recovered ok', characterCount: 12 }],
      pagination: {
        page: 1,
        limit: 1,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });

    renderDetailRoute();
    expect(
      await screen.findByText(
        'Text extraction took too long. You can try processing again.',
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry Extraction' }));

    expect(conflictSpy).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(/already being processed/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Extract Text' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Refresh Status' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Refresh Status' }));
    expect(
      await screen.findByRole('heading', {
        level: 2,
        name: 'Extracted Study Reader',
      }),
    ).toBeInTheDocument();
  });

  it('supports retrying failed extraction directly to ready and deleting/downloading from details', async () => {
    const user = userEvent.setup();
    const failed = makeMaterial({
      status: 'failed',
      processingErrorCode: 'INVALID_PDF',
    });
    const ready = makeMaterial({
      status: 'ready',
      pageCount: 1,
      pagesWithText: 1,
      characterCount: 14,
      hasExtractableText: true,
    });

    vi.spyOn(materialService, 'getMaterial')
      .mockResolvedValueOnce({ material: failed })
      .mockResolvedValueOnce({ material: ready });
    const processSpy = vi
      .spyOn(materialService, 'processMaterial')
      .mockResolvedValueOnce({ material: ready });
    vi.spyOn(materialService, 'getMaterialPages').mockResolvedValue({
      materialId: 'mat-42',
      status: 'ready',
      pages: [{ pageNumber: 1, text: 'Retry success!', characterCount: 14 }],
      pagination: {
        page: 1,
        limit: 1,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
    const downloadSpy = vi
      .spyOn(materialService, 'downloadMaterial')
      .mockResolvedValue({
        fileName: 'cognitive-science.pdf',
        blob: new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
      });
    const deleteSpy = vi
      .spyOn(materialService, 'deleteMaterial')
      .mockResolvedValue({ message: 'Material deleted' });

    renderDetailRoute();

    await user.click(
      await screen.findByRole('button', { name: 'Retry Extraction' }),
    );
    expect(processSpy).toHaveBeenCalledWith('mat-42');
    expect(await screen.findByText('Retry success!')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(downloadSpy).toHaveBeenCalledWith('mat-42', 'cognitive-science.pdf');

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete material?' });
    await user.click(
      within(dialog).getByRole('button', { name: 'Delete Material' }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: 'My Materials' }),
      ).toBeInTheDocument();
    });
    expect(deleteSpy).toHaveBeenCalledWith('mat-42');
  });
});
