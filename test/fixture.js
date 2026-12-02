'use strict';
// Small site used by the build and server tests
module.exports = () => ({
  updatedAt: '2026-01-01T00:00:00.000Z',
  settings: { siteName: 'MetaGLSL', siteUrl: 'https://example.test/site', heroShaderId: 'a1', socials: [], aboutSkills: [] },
  shaders: [
    { id: 'a1', slug: 'liquid', title: 'Liquid', subtitle: 'Chrome', description: 'A *liquid* test.', tags: ['3D'], year: 2026, code: 'void mainImage(out vec4 o, in vec2 f){o=vec4(1);}', series: 'Fluids', process: [{ title: 'Step 1', text: 'Start', code: 'void mainImage(out vec4 o, in vec2 f){o=vec4(0);}' }] },
    { id: 'b2', slug: 'secret-draft', title: 'Secret draft', code: 'void mainImage(out vec4 o, in vec2 f){o=vec4(.5);}', published: false }
  ]
});
