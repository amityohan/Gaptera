import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaterialsPage } from '../pages/MaterialsPage';
import { ApiError } from '../services/api';
import * as materialService from '../services/material.service';
import type { PublicMaterial } from '../types/material';
import { MAX_MATERIAL_FILE_SIZE_BYTES } from '../utils/materialValidation';
import { renderWithRouter } from './renderWithRouter';

function makeUploadedMaterial(
  overrides: Partial<PublicMaterial> = {},
): PublicMaterial {
  return {
    id: 'mat-new',
    originalFileName: 'quantum-mechanics.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 128,
    status: 'uploaded',
    pageCount: null,
    pagesWithText: null,
    characterCount: null,
    hasExtractableText: null,
    extractedAt: null,
    processingErrorCode: null,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    ...overrides,
  };
}

describe('UploadMaterialDialog and upload workflow', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens and closes cleanly via Cancel and close button', async () => {
    const user = userEvent.setup();
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [],
    });

    renderWithRouter(<MaterialsPage />, { route: '/materials' });
    await screen.findByText('Your study library is empty');

    await user.click(screen.getByRole('button', { name: 'Upload Material' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload Study PDF' });
    expect(dialog).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Upload Material' }));
    const reopened = screen.getByRole('dialog', { name: 'Upload Study PDF' });
    await user.click(
      within(reopened).getByRole('button', { name: 'Close upload dialog' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('validates file extension, MIME type, empty files, and 20 MB limit before uploading', async () => {
    const user = userEvent.setup({ applyAccept: false });
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [],
    });
    const uploadSpy = vi.spyOn(materialService, 'uploadMaterial');

    renderWithRouter(<MaterialsPage />, { route: '/materials' });
    await screen.findByText('Your study library is empty');
    await user.click(screen.getByRole('button', { name: 'Upload Material' }));

    const fileInput = screen.getByLabelText('Select PDF file');

    // Wrong extension
    await user.upload(
      fileInput,
      new File(['text'], 'notes.txt', { type: 'application/pdf' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Only .pdf files');

    // Wrong MIME type
    await user.upload(
      fileInput,
      new File(['text'], 'notes.pdf', { type: 'text/plain' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Unsupported file type');

    // Empty file
    await user.upload(
      fileInput,
      new File([], 'empty.pdf', { type: 'application/pdf' }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('empty');

    // Oversized file (> 20 MB)
    const oversizedFile = new File(['%PDF-1.4'], 'huge.pdf', {
      type: 'application/pdf',
    });
    Object.defineProperty(oversizedFile, 'size', {
      value: MAX_MATERIAL_FILE_SIZE_BYTES + 1,
    });
    await user.upload(fileInput, oversizedFile);
    expect(screen.getByRole('alert')).toHaveTextContent('20 MB upload limit');

    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('uploads a picked PDF, refreshes the library, shows success feedback, and does not trigger extraction', async () => {
    const user = userEvent.setup();
    const uploaded = makeUploadedMaterial();
    const listSpy = vi
      .spyOn(materialService, 'listMaterials')
      .mockResolvedValueOnce({ materials: [] })
      .mockResolvedValueOnce({ materials: [uploaded] });
    const uploadSpy = vi
      .spyOn(materialService, 'uploadMaterial')
      .mockResolvedValue({ material: uploaded });
    const processSpy = vi.spyOn(materialService, 'processMaterial');

    renderWithRouter(<MaterialsPage />, { route: '/materials' });
    await screen.findByText('Your study library is empty');

    await user.click(screen.getByRole('button', { name: 'Upload Material' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload Study PDF' });

    const validFile = new File(['%PDF-1.4 body'], 'quantum-mechanics.pdf', {
      type: 'application/pdf',
    });
    await user.upload(within(dialog).getByLabelText('Select PDF file'), validFile);

    expect(within(dialog).getByText('quantum-mechanics.pdf')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Upload PDF' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(uploadSpy).toHaveBeenCalledWith(validFile);
    expect(processSpy).not.toHaveBeenCalled();
    expect(listSpy).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('quantum-mechanics.pdf')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Uploaded "quantum-mechanics.pdf" to your study library.',
    );
  });

  it('supports drag-and-drop selection and surfaces backend upload errors', async () => {
    const user = userEvent.setup();
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [],
    });
    const uploadSpy = vi
      .spyOn(materialService, 'uploadMaterial')
      .mockRejectedValue(
        new ApiError('File does not have a valid PDF signature', 400),
      );

    renderWithRouter(<MaterialsPage />, { route: '/materials' });
    await screen.findByText('Your study library is empty');
    await user.click(screen.getByRole('button', { name: 'Upload Material' }));

    const dialog = screen.getByRole('dialog', { name: 'Upload Study PDF' });
    const dropzone = within(dialog).getByTestId('pdf-dropzone');
    const droppedFile = new File(['forged'], 'forged.pdf', {
      type: 'application/pdf',
    });

    fireEvent.dragEnter(dropzone);
    fireEvent.dragOver(dropzone);
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [droppedFile],
      },
    });

    expect(within(dialog).getByText('forged.pdf')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Upload PDF' }));

    expect(uploadSpy).toHaveBeenCalledWith(droppedFile);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'File does not have a valid PDF signature',
    );
    expect(dialog).toBeInTheDocument();
  });
});
