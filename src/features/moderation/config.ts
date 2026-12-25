export const moderationMainDefaults = {
  reports: {
    resolvedReportLifetimeDays: 7,
  },
  chat: {
    enabled: true,
    allowMentions: true,
    logToConsole: false,
    loggingEnabled: true,
    logExpirationDays: 7,
    cooldownSeconds: 2,
    preventDuplicateMessages: true,
    maxCapsPercentage: 70,
    blockedWords: ['badword1', 'badword2'],
  },
  jail: {
    muteInmates: false,
  },
  escalation: {
    enabled: false,
    steps: [
      {
        warnCount: 3,
        action: 'mute' as 'mute' | 'jail' | 'ban',
        duration: '30m',
        reason: 'Escalated after 3 warnings',
      },
      { warnCount: 5, action: 'jail' as 'mute' | 'jail' | 'ban', duration: '1h', reason: 'Escalated after 5 warnings' },
      { warnCount: 7, action: 'ban' as 'mute' | 'jail' | 'ban', duration: '1d', reason: 'Escalated after 7 warnings' },
    ],
  },
};

export default moderationMainDefaults;
