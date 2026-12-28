import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: 'Auxer',
  description: '无头流程图引擎、自动布局、Canvas 2D / SVG 双渲染器与轻量 Vue 3 绑定',
  head: [
    ['meta', { name: 'theme-color', content: '#18a058' }],
    [
      'link',
      {
        rel: 'alternate icon',
        href: '/favicon.ico',
        type: 'image/png',
        sizes: '16x16'
      }
    ]
  ],
  vite: {
    resolve: {
      conditions: ['auxer:source']
    },
    css: {
      preprocessorOptions: {
        scss: { api: 'modern-compiler' }
      }
    },
    ssr: {
      noExternal: ['@auxer/flow', '@auxer/flow-vue']
    }
  },
  themeConfig: {
    nav: [
      { text: '指南', link: '/guide/' },
      { text: 'Vue 绑定', link: '/guide/vue' },
      { text: '状态机', link: '/guide/state-machine' },
      { text: '架构', link: '/design/architecture' },
      { text: 'npm', link: 'https://www.npmjs.com/package/@auxer/flow' }
    ],
    sidebar: {
      '/guide/': [
        {
          text: '使用指南',
          items: [
            { text: '快速开始', link: '/guide/' },
            { text: '核心引擎 (@auxer/flow)', link: '/guide/core' },
            { text: '布局与渲染器', link: '/guide/layout-renderer' },
            { text: 'Vue 3 绑定 (@auxer/flow-vue)', link: '/guide/vue' },
            { text: '状态机适配器', link: '/guide/state-machine' }
          ]
        },
        {
          text: '架构与契约',
          items: [{ text: '架构准则', link: '/design/architecture' }]
        }
      ],
      '/design/': [
        {
          text: '架构与契约',
          items: [{ text: '架构准则', link: '/design/architecture' }]
        },
        {
          text: '使用指南',
          items: [{ text: '返回快速开始', link: '/guide/' }]
        }
      ]
    },
    socialLinks: [{ icon: 'github', link: 'https://github.com/Protagonistss/auxer' }],
    search: {
      provider: 'local'
    },
    outline: {
      label: '本页目录'
    },
    docFooter: {
      prev: '上一页',
      next: '下一页'
    },
    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2022-present Protagonistss'
    }
  }
})
