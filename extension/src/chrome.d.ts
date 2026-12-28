declare namespace chrome {
  namespace storage {
    const local: {
      get(keys: string | string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
    };
  }
  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
      active?: boolean;
    }
    function query(queryInfo: { url?: string | string[] }): Promise<Tab[]>;
    function sendMessage<T = unknown>(tabId: number, message: unknown): Promise<T>;
  }
  namespace scripting {
    function executeScript(injection: {
      target: { tabId: number };
      files?: string[];
    }): Promise<unknown[]>;
  }
  namespace declarativeNetRequest {
    interface ModifyHeaderInfo {
      header: string;
      operation: 'append' | 'set' | 'remove';
      value?: string;
    }
    interface Rule {
      id: number;
      priority?: number;
      action: {
        type: string;
        requestHeaders?: ModifyHeaderInfo[];
      };
      condition: {
        urlFilter?: string;
        initiatorDomains?: string[];
        resourceTypes?: string[];
      };
    }
    function updateDynamicRules(options: {
      removeRuleIds?: number[];
      addRules?: Rule[];
    }): Promise<void>;
  }
  namespace runtime {
    const id: string;
    const lastError: { message?: string } | undefined;
    function sendMessage<T = unknown>(
      message: unknown,
      callback: (response: { ok: boolean; data?: T; error?: string }) => void
    ): void;
    const onMessage: {
      addListener(
        callback: (
          message: never,
          sender: unknown,
          sendResponse: (response: unknown) => void
        ) => boolean | void
      ): void;
    };
    const onInstalled: {
      addListener(callback: () => void): void;
    };
  }
}
