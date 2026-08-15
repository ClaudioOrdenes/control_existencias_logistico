/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  transpilePackages: ['@control-existencias/shared'],
};

export default nextConfig;
