import { describe, expect, it } from 'vitest';
import { driveFileFromUrl, driveFolderId, drivePreviewUrl } from '../src/integrations';

describe('Drive de Cifras (sem API do Google)', () => {
  it('entende links de pasta e de arquivo', () => {
    expect(driveFolderId('https://drive.google.com/drive/folders/1AbC_def-GHIjkl?usp=sharing')).toBe('1AbC_def-GHIjkl');
    expect(driveFileFromUrl('https://drive.google.com/file/d/1PdfFile_abcdEF/view?usp=drive_link')).toEqual({ id: '1PdfFile_abcdEF', mimeType: 'application/octet-stream' });
    expect(driveFileFromUrl('https://docs.google.com/document/d/1DocAbc_12345/edit')).toEqual({ id: '1DocAbc_12345', mimeType: 'application/vnd.google-apps.document' });
    expect(driveFileFromUrl('https://docs.google.com/spreadsheets/d/1Sheet_123456/edit#gid=0')?.mimeType).toBe('application/vnd.google-apps.spreadsheet');
    expect(driveFileFromUrl('https://drive.google.com/open?id=1OpenId_12345')?.id).toBe('1OpenId_12345');
    expect(driveFileFromUrl('https://exemplo.com/x')).toBeNull();
  });
  it('monta o endereço de visualização dentro do app', () => {
    expect(drivePreviewUrl({ id: 'x', mimeType: 'application/vnd.google-apps.document' })).toBe('https://docs.google.com/document/d/x/preview');
    expect(drivePreviewUrl({ id: 'y', mimeType: 'application/octet-stream' })).toBe('https://drive.google.com/file/d/y/preview');
  });
});
