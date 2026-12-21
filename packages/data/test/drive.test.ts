import { describe, expect, it } from 'vitest';
import { driveFolderId, drivePreviewUrl, listDriveFolder } from '../src/integrations';

describe('Drive de Cifras', () => {
  it('lista a pasta com paginação e monta os links de visualização', async () => {
    const calls: string[] = [];
    const fake = (async (url: string) => {
      calls.push(url);
      const page2 = url.includes('pageToken=p2');
      return new Response(JSON.stringify(page2
        ? { files: [{ id: 'f2', name: 'B.pdf', mimeType: 'application/pdf' }] }
        : { files: [{ id: 'd1', name: 'Natal', mimeType: 'application/vnd.google-apps.folder' }], nextPageToken: 'p2' }), { status: 200 });
    }) as unknown as typeof fetch;
    const files = await listDriveFolder('FOLDER123456', 'KEY', fake);
    expect(files.map((f) => f.id)).toEqual(['d1', 'f2']);
    expect(new URL(calls[0]).searchParams.get('q')).toBe("'FOLDER123456' in parents and trashed = false");
    expect(calls[0]).toContain('key=KEY');
    expect(driveFolderId('https://drive.google.com/drive/folders/1AbC_def-GHIjkl?usp=sharing')).toBe('1AbC_def-GHIjkl');
    expect(drivePreviewUrl({ id: 'x', mimeType: 'application/vnd.google-apps.document' })).toBe('https://docs.google.com/document/d/x/preview');
    expect(drivePreviewUrl({ id: 'y', mimeType: 'application/pdf' })).toBe('https://drive.google.com/file/d/y/preview');
  });
  it('explica os erros mais comuns', async () => {
    const err = (status: number, message: string) => (async () => new Response(JSON.stringify({ error: { message } }), { status })) as unknown as typeof fetch;
    await expect(listDriveFolder('F', 'K', err(404, 'File not found'))).rejects.toThrow(/qualquer pessoa com o link/);
    await expect(listDriveFolder('F', 'K', err(400, 'API key not valid'))).rejects.toThrow(/chave do Google é inválida/);
  });
});
