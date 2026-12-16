/** The largest texture side the GPU can make: it caps the map's render targets, an export's size and a text's picture. */
export function maxTextureSize(): number {
    const gl = canvas.app.renderer.gl;
    return gl?.getParameter(gl.MAX_TEXTURE_SIZE) ?? 4096;
}
