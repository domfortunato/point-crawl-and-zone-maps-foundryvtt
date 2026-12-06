// The GLSL of the layer's filters, moved as they were written in _draw: the strings, their indentation
// included, are what PIXI compiles and caches programs by, so they stay byte for byte the same.

/** The line filter's vertex shader: the mask texture's coordinates on the screen besides the line texture's. */
export const LINE_VERTEX = `
            attribute vec2 aVertexPosition;

            uniform mat3 projectionMatrix;

            varying vec2 vTextureCoord;
            varying vec2 vMaskTextureCoord;

            uniform vec4 inputSize;
            uniform vec4 outputFrame;
            uniform vec2 screenDimensions;

            vec4 filterVertexPosition( void )
            {
                vec2 position = aVertexPosition * max(outputFrame.zw, vec2(0.)) + outputFrame.xy;

                return vec4((projectionMatrix * vec3(position, 1.0)).xy, 0.0, 1.0);
            }

            vec2 filterTextureCoord( void )
            {
                return aVertexPosition * (outputFrame.zw * inputSize.zw);
            }

            void main(void)
            {
                gl_Position = filterVertexPosition();
                vTextureCoord = filterTextureCoord();
                vMaskTextureCoord = (vTextureCoord * inputSize.xy + outputFrame.xy) / screenDimensions;
            }
        `;

/** The line filter's fragment shader: the drawn lines, cut away where a symbol or label masks them. */
export const LINE_FRAGMENT = `
            uniform sampler2D uSampler;
            uniform sampler2D lineTexture;
            uniform sampler2D maskTexture;

            varying vec2 vTextureCoord;
            varying vec2 vMaskTextureCoord;

            void main(void)
            {
                vec2 uv = vMaskTextureCoord;
                vec4 line = texture2D(lineTexture, uv);
                vec4 mask = texture2D(maskTexture, uv);
                gl_FragColor = line * (1.0 - mask.a);
                gl_FragColor.a = line.a * (1.0 - mask.a);
            }
        `;

/** Paints a symbol's art in one color, keeping its alpha. */
export const TINT_FRAGMENT = `
            varying vec2 vTextureCoord;
            uniform sampler2D uSampler;
            uniform vec3 tintColor;

            void main(void)
            {
                vec4 s = texture2D(uSampler, vTextureCoord);
                gl_FragColor.a = s.a;
                gl_FragColor.rgb = tintColor * s.a;
            }
        `;

/** Paints a halo copy of a symbol's art in one color, at an alpha given for the whole halo. */
export const HALO_FRAGMENT = `
            varying vec2 vTextureCoord;
            uniform sampler2D uSampler;
            uniform vec3 tintColor;
            uniform float alpha;

            void main(void)
            {
                float a = texture2D(uSampler, vTextureCoord).a * alpha;
                gl_FragColor = vec4(tintColor * a, a);
            }
        `;
