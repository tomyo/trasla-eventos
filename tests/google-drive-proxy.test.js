import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';

const realFetch = globalThis.fetch;

const proxyModule = await import('../api/google-drive-proxy.js');
const handler = proxyModule.default;

const LH3_ID = '1ksx_JOC8YTl4nqm32HrtBuQ8hkvktuZz';

function proxyUrl(target) {
  return `https://eventos.trasla.com.ar/api/google-drive-proxy?url=${encodeURIComponent(target)}`;
}

function upstreamResponse(bytes, type, url = 'https://irrelevant.invalid/first-call') {
  const body = typeof bytes === 'string' ? Buffer.from(bytes) : bytes;
  return {
    ok: true,
    status: 200,
    url,
    headers: new Headers({ 'content-type': type }),
    arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
  };
}

/** fetch stub that pops canned responses from a queue, recording every URL. */
function stubFetch(queue) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const next = queue.shift();
    if (!next) throw new Error(`unexpected fetch #${calls.length}: ${url}`);
    return next;
  };
  return calls;
}

describe('google-drive-proxy', () => {
  beforeEach(() => {});
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('passes JPEG upstream through untouched, with explicit Content-Length', async () => {
    const calls = stubFetch([upstreamResponse('jpeg-bytes', 'image/jpeg')]);

    const res = await handler(new Request(proxyUrl(`https://lh3.googleusercontent.com/d/${LH3_ID}=w1080-rj`)));

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.equal(res.headers.get('content-length'), String(Buffer.byteLength('jpeg-bytes')));
    assert.equal(await res.text(), 'jpeg-bytes');
    // No re-encode refetch for JPEG input.
    assert.equal(calls.length, 1);
  });

  it('refetches PNG upstream with -rj appended and serves the JPEG', async () => {
    const calls = stubFetch([
      upstreamResponse('png-bytes', 'image/png', `https://lh3.googleusercontent.com/d/${LH3_ID}=w1080`),
      upstreamResponse('reencoded-jpeg', 'image/jpeg'),
    ]);

    const res = await handler(new Request(proxyUrl(`https://lh3.googleusercontent.com/d/${LH3_ID}=w1080`)));

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.equal(await res.text(), 'reencoded-jpeg');
    assert.equal(calls.length, 2);
    assert.equal(calls[1], `https://lh3.googleusercontent.com/d/${LH3_ID}=w1080-rj`);
  });

  it('rewrites drive.google.com uc?id targets to the lh3 =rj form', async () => {
    const calls = stubFetch([
      {
        ...upstreamResponse('png-bytes', 'image/png'),
        url: `https://drive.usercontent.google.com/download?id=${LH3_ID}`,
      },
      upstreamResponse('reencoded-jpeg', 'image/jpeg'),
    ]);

    const res = await handler(new Request(proxyUrl(`https://drive.google.com/uc?id=${LH3_ID}`)));

    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.equal(calls.length, 2);
    assert.equal(calls[1], `https://lh3.googleusercontent.com/d/${LH3_ID}=rj`);
  });

  it('appends =rj when the googleusercontent URL has no size params', async () => {
    const calls = stubFetch([
      upstreamResponse('png-bytes', 'image/png', `https://lh3.googleusercontent.com/d/${LH3_ID}`),
      upstreamResponse('reencoded-jpeg', 'image/jpeg'),
    ]);

    await handler(new Request(proxyUrl(`https://lh3.googleusercontent.com/d/${LH3_ID}`)));

    assert.equal(calls[1], `https://lh3.googleusercontent.com/d/${LH3_ID}=rj`);
  });

  it('falls back to the original bytes when the re-encode fetch fails', async () => {
    const calls = stubFetch([
      upstreamResponse('png-bytes', 'image/png'),
      new Error('google refused'), // re-encode throws
    ]);
    // The handler catches the error, so replace the thrower: queue items must
    // be responses; simulate failure with a non-ok response instead.
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      if (calls.length === 1) return upstreamResponse('png-bytes', 'image/png', `https://lh3.googleusercontent.com/d/${LH3_ID}=w1080`);
      return { ok: false, status: 404, headers: new Headers() };
    };

    const res = await handler(new Request(proxyUrl(`https://lh3.googleusercontent.com/d/${LH3_ID}=w1080`)));

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(await res.text(), 'png-bytes');
    assert.equal(calls.length, 2);
  });

  it('keeps videos untouched by the re-encode path', async () => {
    const calls = stubFetch([upstreamResponse('mp4-bytes', 'video/mp4')]);

    const res = await handler(new Request(proxyUrl(`https://lh3.googleusercontent.com/d/${LH3_ID}`)));

    assert.equal(res.headers.get('content-type'), 'video/mp4');
    assert.equal(await res.text(), 'mp4-bytes');
    assert.equal(calls.length, 1);
  });

  it('answers HEAD with headers only', async () => {
    stubFetch([upstreamResponse('jpeg-bytes', 'image/jpeg')]);

    const res = await handler(
      new Request(proxyUrl(`https://lh3.googleusercontent.com/d/${LH3_ID}=w1080-rj`), { method: 'HEAD' })
    );

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.equal(await res.text(), '');
  });

  it('rejects non-media upstream with 415', async () => {
    stubFetch([upstreamResponse('<html>not an image</html>', 'text/html')]);

    const res = await handler(new Request(proxyUrl(`https://lh3.googleusercontent.com/d/${LH3_ID}`)));

    assert.equal(res.status, 415);
  });

  it('rejects disallowed hosts with 403', async () => {
    const calls = stubFetch([]); // no fetch should happen

    const res = await handler(new Request(proxyUrl('https://evil.example.com/image.png')));

    assert.equal(res.status, 403);
    assert.equal(calls.length, 0);
  });
});
