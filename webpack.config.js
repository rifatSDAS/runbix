const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer'); // Fixed import syntax

module.exports = (env, argv) => {
    const isProduction = argv.mode === 'production';

    return {
        context: path.resolve(__dirname), // Explicitly set the context
        entry: './src/index.js',
        output: {
            path: path.resolve(__dirname, 'dist'),
            filename: 'js/[name].[contenthash].js',
            chunkFilename: 'js/[name].[contenthash].js', // Added explicit chunkFilename
            publicPath: isProduction ? '/' : '/', // Ensure the public path is set correctly for routing
            clean: true,
        },
        devtool: isProduction ? 'source-map' : 'eval-source-map',
        devServer: {
            static: {
                directory: path.resolve(__dirname, 'dist'),
            },
            port: 8080,
            hot: true,
            compress: true,
            open: true,
            historyApiFallback: true,
            proxy: [{
                context: ['/api'],
                target: 'http://localhost:5000'
            }]
        },
        module: {
            rules: [
                {
                    test: /\.js$/,
                    exclude: /node_modules/,
                    use: {
                        loader: 'babel-loader',
                        options: {
                            presets: ['@babel/preset-env']
                        }
                    }
                },
                {
                    test: /\.css$/,
                    use: [
                        isProduction ? MiniCssExtractPlugin.loader : 'style-loader',
                        {
                            loader: 'css-loader',
                            options: {
                                sourceMap: true,
                            },
                        },
                    ],
                },
                // Handling Leaflet specific assets
                {
                    test: /leaflet\.css$/,
                    use: [
                        isProduction ? MiniCssExtractPlugin.loader : 'style-loader',
                        'css-loader'
                    ]
                },
                {
                    test: /\.(png|svg|jpg|jpeg|gif)$/i,
                    type: 'asset/resource',
                    generator: {
                        filename: 'assets/images/[name][ext]'
                    }
                },
                {
                    test: /\.(woff|woff2|eot|ttf|otf)$/i,
                    type: 'asset/resource',
                    generator: {
                        filename: 'assets/fonts/[name][ext]'
                    }
                },
                {
                    test: /\.(json)$/,
                    type: "asset/resource",
                    generator: {
                        filename: "assets/data/[name][ext]",
                    },
                },
            ]
        },
        plugins: [
            new HtmlWebpackPlugin({
                template: './public/index.html',
                filename: 'index.html',
                inject: 'body'
            }),
            new CopyWebpackPlugin({
                patterns: [
                    {
                        from: 'public/assets',
                        to: 'assets',
                        noErrorOnMissing: true
                    },
                    {
                        from: 'public/favicon.ico',
                        to: 'favicon.ico',
                        noErrorOnMissing: true
                    },
                    // Copy Leaflet images for proper plugin functionality
                    {
                        from: 'node_modules/leaflet/dist/images',
                        to: 'assets/images/leaflet',
                        noErrorOnMissing: true
                    },
                    {
                        from: 'node_modules/leaflet-search/images',
                        to: 'assets/images/leaflet-search',
                        noErrorOnMissing: true
                    },
                    {
                        from: 'node_modules/leaflet-draw/dist/images',
                        to: 'assets/images/leaflet-draw',
                        noErrorOnMissing: true
                    }
                ]
            }),
            new BundleAnalyzerPlugin({
                analyzerMode: isProduction ? 'static' : 'disabled',
                analyzerPort: 8888,
                openAnalyzer: false,
            }),
            ...(isProduction ? [
                new MiniCssExtractPlugin({
                    filename: 'css/[name].[contenthash].css'
                })
            ] : [])
        ],
        optimization: {
            splitChunks: {
                chunks: 'all',
                cacheGroups: {
                    vendor: {
                        test: /[\\/]node_modules[\\/]/,
                        name: 'vendors',
                        chunks: 'all',
                        priority: -10
                    },
                    default: {
                        minChunks: 2,
                        priority: -20,
                        reuseExistingChunk: true
                    }
                }
            },
            runtimeChunk: 'single'
        },
        resolve: {
            extensions: ['.js'],
            alias: {
                '@': path.resolve(__dirname, 'src'),
                'utils': path.resolve(__dirname, 'src/utils'),
                'styles': path.resolve(__dirname, 'src/styles'),
                'mockData': path.resolve(__dirname, 'src/utils/mockData.js')
            }
        }
    };
};