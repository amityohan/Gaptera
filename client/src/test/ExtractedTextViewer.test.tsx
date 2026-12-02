import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExtractedTextViewer } from '../components/materials/ExtractedTextViewer';
import { ApiError } from '../services/api';
import * as materialService from '../services/material.service';
import type {
  MaterialPagesResponse,
  PublicMaterial,
} from '../types/material';
import { renderWithRouter } from './renderWithRouter';

function makeReadyMaterial(
  overrides: Partial<PublicMaterial> = {},
): PublicMaterial {
  return {
    id: 'mat-reader-1',
    originalFileName: 'deep-work.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 4096,
    status: 'ready',
    pageCount: 3,
    pagesWithText: 2,
    characterCount: 44,
    hasExtractableText: true,
    extractedAt: '2026-12-01T11:00:00.000Z',
    processingErrorCode: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T11:00:00.000Z',
    ...overrides,
  };
}

function makePagesResponse(
  page: number,
  totalPages: number,
  text: string,
): MaterialPagesResponse {
  return {
    materialId: 'mat-reader-1',
    status: 'ready',
    pages: [{ pageNumber: page, text, characterCount: text.length }],
    pagination: {
      page,
      limit: 1,
      totalItems: totalPages,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1 && totalPages > 0,
    },
  };
}

describe('ExtractedTextViewer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests pages with limit=1, navigates Previous/Next, enforces boundary controls, and handles empty pages', async () => {
    const user = userEvent.setup();
    const pagesSpy = vi
      .spyOn(materialService, 'getMaterialPages')
      .mockResolvedValueOnce(
        makePagesResponse(1, 3, 'First page paragraph one.\n\nParagraph two.'),
      )
      .mockResolvedValueOnce(makePagesResponse(2, 3, ''))
      .mockResolvedValueOnce(makePagesResponse(3, 3, 'Third page final text.'));

    renderWithRouter(<ExtractedTextViewer material={makeReadyMaterial()} />);

    expect(
      await screen.findByText(/First page paragraph one\./),
    ).toBeInTheDocument();
    expect(pagesSpy).toHaveBeenCalledWith('mat-reader-1', 1, 1);

    const prevButton = screen.getByRole('button', { name: 'Previous' });
    const nextButton = screen.getByRole('button', { name: 'Next' });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    // Navigate to blank page 2
    await user.click(nextButton);
    expect(
      await screen.findByText('Page 2 has no extractable text'),
    ).toBeInTheDocument();
    expect(pagesSpy).toHaveBeenCalledWith('mat-reader-1', 2, 1);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();

    // Navigate to last page 3
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(
      await screen.findByText('Third page final text.'),
    ).toBeInTheDocument();
    expect(pagesSpy).toHaveBeenCalledWith('mat-reader-1', 3, 1);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('clears previous page content while loading and handles retryable page errors', async () => {
    const user = userEvent.setup();
    let resolvePage2!: (value: MaterialPagesResponse) => void;

    const pagesSpy = vi
      .spyOn(materialService, 'getMaterialPages')
      .mockResolvedValueOnce(makePagesResponse(1, 3, 'Unique page one text'))
      .mockRejectedValueOnce(new ApiError('Temporary page read failure', 500))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePage2 = resolve;
          }),
      );

    renderWithRouter(<ExtractedTextViewer material={makeReadyMaterial()} />);

    expect(await screen.findByText('Unique page one text')).toBeInTheDocument();

    // Advance to page 2 -> triggers failure
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Temporary page read failure',
    );
    expect(screen.queryByText('Unique page one text')).not.toBeInTheDocument();

    // Click Retry Page -> enters loading state cleanly and resolves page 2
    await user.click(screen.getByRole('button', { name: 'Retry Page' }));
    expect(screen.getByText('Loading page 2…')).toBeInTheDocument();
    expect(screen.queryByText('Unique page one text')).not.toBeInTheDocument();

    resolvePage2(makePagesResponse(2, 3, 'Loaded page two after retry'));
    expect(
      await screen.findByText('Loaded page two after retry'),
    ).toBeInTheDocument();
    expect(pagesSpy).toHaveBeenCalledTimes(3);
  });

  it('displays scanned/non-extractable PDF guidance without fetching pages', () => {
    const pagesSpy = vi.spyOn(materialService, 'getMaterialPages');

    renderWithRouter(
      <ExtractedTextViewer
        material={makeReadyMaterial({
          pageCount: 4,
          pagesWithText: 0,
          characterCount: 0,
          hasExtractableText: false,
        })}
      />,
    );

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'No selectable text found in this PDF',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/scanned or image-based/i)).toBeInTheDocument();
    expect(pagesSpy).not.toHaveBeenCalled();
  });

  it('ignores stale page responses during rapid navigation', async () => {
    const user = userEvent.setup();
    let resolvePage2!: (value: MaterialPagesResponse) => void;
    let resolvePage3!: (value: MaterialPagesResponse) => void;

    const pagesSpy = vi
      .spyOn(materialService, 'getMaterialPages')
      .mockResolvedValueOnce(makePagesResponse(1, 3, 'Initial page 1'))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePage2 = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePage3 = resolve;
          }),
      );

    renderWithRouter(<ExtractedTextViewer material={makeReadyMaterial()} />);
    expect(await screen.findByText('Initial page 1')).toBeInTheDocument();

    const nextButton = screen.getByRole('button', { name: 'Next' });
    await user.click(nextButton);
    await user.click(nextButton);

    await waitFor(() => {
      expect(pagesSpy).toHaveBeenCalledTimes(3);
    });
    expect(screen.getByText('Loading page 3…')).toBeInTheDocument();

    // Resolve newest request (page 3) first, then stale request (page 2)
    resolvePage3(makePagesResponse(3, 3, 'Newest page 3 text'));
    expect(await screen.findByText('Newest page 3 text')).toBeInTheDocument();

    resolvePage2(makePagesResponse(2, 3, 'Stale page 2 text'));
    await waitFor(() => {
      expect(screen.getByText('Newest page 3 text')).toBeInTheDocument();
    });
    expect(screen.queryByText('Stale page 2 text')).not.toBeInTheDocument();
  });
});
