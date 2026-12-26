export const reportsNavItems = [
  {
    titleKey: 'globals.terms.overview',
    href: '/reports/overview',
    permission: 'reports:manage',
    icon: 'bar_chart'
  }
]

export const viajudNavItems = [
  {
    titleKey: 'viajud.nav.home',
    href: '/viajud/inicio',
    permission: 'viajud:read',
    icon: 'home'
  },
  {
    // One entry for each court with an access; the sidebar lists them.
    titleKey: 'viajud.nav.notices',
    href: '/viajud/intimacoes',
    permission: 'viajud:read',
    icon: 'mail',
    courts: true
  },
  {
    // Out of the sidebar by the office's choice; the command palette still opens it.
    titleKey: 'viajud.nav.cases',
    href: '/viajud/processos',
    permission: 'viajud:read',
    icon: 'folder_open',
    inSidebar: false
  },
  {
    titleKey: 'viajud.nav.calculation',
    href: '/viajud/calculo',
    permission: 'viajud:read',
    icon: 'calculate'
  },
  {
    titleKey: 'viajud.nav.rules',
    href: '/viajud/aprendizado',
    permission: 'viajud:read',
    icon: 'school'
  }
]

export const adminNavItems = [
  {
    titleKey: 'globals.terms.workspace',
    icon: 'settings',
    children: [
      {
        titleKey: 'globals.terms.general',
        href: '/admin/general',
        permission: 'general_settings:manage',
        icon: 'settings'
      },
      {
        titleKey: 'globals.terms.businessHour',
        href: '/admin/business-hours',
        createRouteName: 'new-business-hours',
        permission: 'business_hours:manage',
        isTitleKeyPlural: true,
        icon: 'schedule'
      },
      {
        titleKey: 'globals.terms.slaPolicy',
        href: '/admin/sla',
        createRouteName: 'new-sla',
        permission: 'sla:manage',
        isTitleKeyPlural: true,
        icon: 'timer'
      }
    ]
  },
  {
    titleKey: 'globals.terms.helpCenter',
    badgeKey: 'globals.terms.beta',
    icon: 'menu_book',
    children: [
      {
        titleKey: 'globals.terms.helpCenter',
        href: '/admin/help-center',
        permission: 'help_center:manage',
        icon: 'menu_book'
      }
    ]
  },
  {
    titleKey: 'admin.ai.title',
    badgeKey: 'globals.terms.beta',
    icon: 'auto_awesome',
    children: [
      {
        titleKey: 'globals.terms.provider',
        href: '/admin/ai/providers',
        permission: 'ai:manage',
        isTitleKeyPlural: true,
        icon: 'auto_awesome'
      },
      {
        titleKey: 'admin.ai.snippets',
        href: '/admin/ai/snippets',
        permission: 'ai:manage',
        isTitleKeyPlural: true,
        icon: 'article'
      },
      {
        titleKey: 'admin.ai.editorPrompts',
        href: '/admin/ai/editor-prompts',
        permission: 'ai:manage',
        isTitleKeyPlural: true,
        icon: 'auto_fix_high'
      },
      {
        titleKey: 'admin.ai.suggestions',
        href: '/admin/ai/suggestions',
        permission: 'ai:manage',
        isTitleKeyPlural: true,
        icon: 'lightbulb'
      },
      {
        titleKey: 'admin.ai.tools',
        href: '/admin/ai/tools',
        createRouteName: 'new-ai-tool',
        permission: 'ai:manage',
        isTitleKeyPlural: true,
        icon: 'build'
      },
      {
        titleKey: 'admin.ai.assistants',
        href: '/admin/ai/assistants',
        createRouteName: 'new-ai-assistant',
        permission: 'ai:manage',
        isTitleKeyPlural: true,
        icon: 'smart_toy'
      }
    ]
  },
  {
    titleKey: 'globals.terms.channel',
    isTitleKeyPlural: true,
    icon: 'inbox',
    children: [
      {
        titleKey: 'globals.terms.inbox',
        href: '/admin/inboxes',
        createRouteName: 'new-inbox',
        permission: 'inboxes:manage',
        isTitleKeyPlural: true,
        icon: 'inbox'
      },
      {
        titleKey: 'admin.whatsappTemplates.title',
        href: '/admin/whatsapp/templates',
        permission: 'inboxes:manage',
        icon: 'WhatsApp'
      }
    ]
  },
  {
    titleKey: 'globals.terms.conversation',
    isTitleKeyPlural: true,
    icon: 'chat',
    children: [
      {
        titleKey: 'globals.terms.tag',
        href: '/admin/conversations/tags',
        permission: 'tags:manage',
        isTitleKeyPlural: true,
        icon: 'sell'
      },
      {
        titleKey: 'globals.terms.customAttribute',
        href: '/admin/custom-attributes',
        permission: 'custom_attributes:manage',
        isTitleKeyPlural: true,
        icon: 'tune'
      },
      {
        titleKey: 'globals.terms.sharedView',
        href: '/admin/conversations/shared-views',
        createRouteName: 'new-shared-view',
        permission: 'shared_views:manage',
        isTitleKeyPlural: true,
        icon: 'visibility'
      }
    ]
  },
  {
    titleKey: 'globals.terms.productivity',
    icon: 'bolt',
    children: [
      {
        titleKey: 'globals.terms.macro',
        href: '/admin/conversations/macros',
        createRouteName: 'new-macro',
        permission: 'macros:manage',
        isTitleKeyPlural: true,
        icon: 'bolt'
      },
      {
        titleKey: 'globals.terms.automation',
        href: '/admin/automations',
        createRouteName: 'new-automation',
        permission: 'automations:manage',
        isTitleKeyPlural: true,
        icon: 'account_tree'
      }
    ]
  },
  {
    titleKey: 'globals.terms.teammate',
    isTitleKeyPlural: true,
    icon: 'group',
    children: [
      {
        titleKey: 'globals.terms.agent',
        href: '/admin/teams/agents',
        createRouteName: 'new-agent',
        permission: 'users:manage',
        isTitleKeyPlural: true,
        icon: 'person'
      },
      {
        titleKey: 'globals.terms.team',
        href: '/admin/teams/teams',
        createRouteName: 'new-team',
        permission: 'teams:manage',
        isTitleKeyPlural: true,
        icon: 'group'
      },
      {
        titleKey: 'globals.terms.role',
        href: '/admin/teams/roles',
        createRouteName: 'new-role',
        permission: 'roles:manage',
        isTitleKeyPlural: true,
        icon: 'shield'
      },
      {
        titleKey: 'globals.terms.activityLog',
        href: '/admin/teams/activity-log',
        permission: 'activity_logs:manage',
        isTitleKeyPlural: true,
        icon: 'receipt_long'
      }
    ]
  },
  {
    titleKey: 'globals.terms.notification',
    isTitleKeyPlural: true,
    icon: 'notifications',
    children: [
      {
        titleKey: 'globals.terms.email',
        href: '/admin/notification',
        permission: 'notification_settings:manage',
        icon: 'mail'
      },
      {
        titleKey: 'globals.terms.template',
        href: '/admin/templates',
        createRouteName: 'new-template',
        permission: 'templates:manage',
        isTitleKeyPlural: true,
        icon: 'description'
      }
    ]
  },
  {
    titleKey: 'globals.terms.security',
    icon: 'lock',
    children: [
      {
        titleKey: 'globals.terms.sso',
        href: '/admin/sso',
        createRouteName: 'new-sso',
        permission: 'oidc:manage',
        icon: 'key'
      }
    ]
  },
  {
    titleKey: 'viajud.title',
    icon: 'gavel',
    children: [
      {
        titleKey: 'viajud.admin.courts',
        href: '/admin/viajud/tribunais',
        permission: 'viajud:manage',
        icon: 'account_balance'
      },
      {
        titleKey: 'viajud.admin.certificate',
        href: '/admin/viajud/certificado',
        permission: 'viajud:manage',
        icon: 'workspace_premium'
      },
      {
        titleKey: 'viajud.admin.options',
        href: '/admin/viajud/opcoes',
        permission: 'viajud:manage',
        icon: 'tune'
      },
      {
        titleKey: 'viajud.admin.aiUsage',
        href: '/admin/viajud/uso-ia',
        permission: 'viajud:manage',
        icon: 'bar_chart'
      }
    ]
  },
  {
    titleKey: 'globals.terms.integration',
    isTitleKeyPlural: true,
    icon: 'extension',
    children: [
      {
        titleKey: 'globals.terms.webhook',
        href: '/admin/webhooks',
        createRouteName: 'new-webhook',
        permission: 'webhooks:manage',
        isTitleKeyPlural: true,
        icon: 'webhook'
      },
      {
        titleKey: 'globals.terms.contextLink',
        href: '/admin/context-links',
        createRouteName: 'new-context-link',
        permission: 'context_links:manage',
        isTitleKeyPlural: true,
        icon: 'link'
      }
    ]
  }
]

export const accountNavItems = [
  {
    titleKey: 'globals.terms.profile',
    href: '/account/profile',
    icon: 'account_circle'
  },
  {
    titleKey: 'globals.terms.notification',
    href: '/account/notifications',
    isTitleKeyPlural: true,
    icon: 'notifications'
  }
]

export const contactNavItems = [
  {
    titleKey: 'globals.terms.contact',
    allLabelKey: 'contact.allContacts',
    href: '/contacts',
    isTitleKeyPlural: true,
    icon: 'contact_page'
  }
]
