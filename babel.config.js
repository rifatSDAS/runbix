// Only used by jest; webpack passes its own presets to babel-loader.
module.exports = (api) => {
  const isTest = api.env('test');
  return isTest ? { presets: [['@babel/preset-env', { targets: { node: 'current' } }]] } : {};
};
