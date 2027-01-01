const vertexSource = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * .5 + .5;
    gl_Position = vec4(position, 0., 1.);
  }
`;

const fragmentSource = `
  precision highp float;
  uniform sampler2D artwork;
  uniform float time;
  varying vec2 uv;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), f.x),
      mix(hash(cell + vec2(0., 1.)), hash(cell + vec2(1., 1.)), f.x), f.y);
  }
  float turbulence(vec2 p) {
    return noise(p) * .55 + noise(p * 2.03 + 17.) * .28 + noise(p * 4.07 + 31.) * .17;
  }
  void main() {
    vec2 st = vec2(uv.x, 1. - uv.y);
    float zoom = 1.025 + .018 * sin(time * .13);
    st = (st - .5) / zoom + .5;
    st.x += .014 * sin(time * .17);
    vec2 pixel = st * vec2(2048., 683.);
    vec2 p = pixel - vec2(1024., 350.);
    mat2 untilt = mat2(.99027, .13917, -.13917, .99027);
    mat2 tilt = mat2(.99027, -.13917, .13917, .99027);
    vec2 plane = untilt * p;
    vec2 orbit = plane / vec2(800., 112.);
    float radius = length(orbit);
    float angle = atan(orbit.y, orbit.x);
    float speed = .65 / sqrt(max(radius, .3));
    // Circular coordinates avoid a seam where the orbital angle wraps.
    float phase = angle - time * speed;
    vec2 flow = vec2(cos(phase), sin(phase)) * 5. + vec2(radius * 35., radius * 57.);
    float diskNoise = turbulence(flow);
    vec2 ring = (pixel - vec2(1024., 330.)) / 260.;
    float ringPhase = atan(ring.y, ring.x) - time * .3;
    vec2 ringFlow = vec2(cos(ringPhase), sin(ringPhase)) * 6. + length(ring) * 24.;
    float lensNoise = turbulence(ringFlow);
    float diskWeight = 1. - smoothstep(90., 150., abs(plane.y));
    float material = mix(lensNoise, diskNoise, diskWeight);
    vec2 diskTangent = tilt * vec2(-sin(angle), cos(angle) * .14);
    vec2 ringTangent = vec2(-sin(ringPhase + time * .3), cos(ringPhase + time * .3));
    vec2 tangent = mix(ringTangent * .5, diskTangent, diskWeight);
    vec2 displacement = tangent * (material - .5) * 16. / vec2(2048., 683.);
    vec3 base = texture2D(artwork, st).rgb;
    vec3 color = texture2D(artwork, st + displacement).rgb;
    vec2 edgeStep = vec2(5. / 2048., 5. / 683.);
    vec3 edgeX = min(texture2D(artwork, st + vec2(edgeStep.x, 0.)).rgb,
      texture2D(artwork, st - vec2(edgeStep.x, 0.)).rgb);
    vec3 edgeY = min(texture2D(artwork, st + vec2(0., edgeStep.y)).rgb,
      texture2D(artwork, st - vec2(0., edgeStep.y)).rgb);
    float interior = min(max(edgeX.r, max(edgeX.g, edgeX.b)), max(edgeY.r, max(edgeY.g, edgeY.b)));
    // Keep the silhouette and core stable while the luminous material advects.
    color = mix(base, color, smoothstep(.12, .6, interior));
    float detail = turbulence(flow * 2.6 + vec2(time * .12, 0.));
    float current = mix(material, detail, diskWeight * .3);
    color *= .67 + current * .75;
    float luminance = dot(color, vec3(.299, .587, .114));
    color = mix(color, vec3(luminance) * vec3(1.13, 1.02, .86), .28);
    gl_FragColor = vec4(color, 1.);
  }
`;

export async function createAccretionRenderer(scene: HTMLElement) {
  const canvas = scene.querySelector<HTMLCanvasElement>("canvas")!;
  const image = scene.querySelector<HTMLImageElement>("img")!;
  await image.decode();
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) throw new Error("WebGL is unavailable");

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(message ?? "Shader compilation failed");
    }
    return shader;
  };
  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram()!;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Shader linking failed");
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(program, "artwork"), 0);
  const timeUniform = gl.getUniformLocation(program, "time");
  let running = false;
  let frame = 0;
  let elapsed = 0;
  let last = 0;
  const draw = () => {
    gl.uniform1f(timeUniform, elapsed);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
  const resize = () => {
    const ratio = Math.min(devicePixelRatio, 1.5);
    canvas.width = Math.round(scene.clientWidth * ratio);
    canvas.height = Math.round(scene.clientHeight * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(scene);
  resize();
  scene.classList.add("shader-ready");
  const tick = (now: number) => {
    if (!running) return;
    if (now - last >= 1000 / 30) {
      elapsed += Math.min((now - last) / 1000, .1);
      last = now;
      draw();
    }
    frame = requestAnimationFrame(tick);
  };
  const setRunning = (value: boolean) => {
    if (value === running) return;
    running = value;
    if (running) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else cancelAnimationFrame(frame);
  };
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    setRunning(false);
    observer.disconnect();
    scene.classList.remove("shader-ready");
  });
  return { setRunning };
}
