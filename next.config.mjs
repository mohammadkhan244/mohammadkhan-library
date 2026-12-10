/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      // Old Library ?tab= links redirect to their new homes
      {
        source: '/library',
        has: [{ type: 'query', key: 'tab', value: 'projects' }],
        destination: '/lab?tab=projects',
        permanent: false,
      },
      {
        source: '/library',
        has: [{ type: 'query', key: 'tab', value: 'tools' }],
        destination: '/lab?tab=tools',
        permanent: false,
      },
      {
        source: '/library',
        has: [{ type: 'query', key: 'tab', value: 'nook' }],
        destination: '/nook',
        permanent: false,
      },
      {
        source: '/library',
        has: [{ type: 'query', key: 'tab', value: 'train' }],
        destination: '/train',
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
