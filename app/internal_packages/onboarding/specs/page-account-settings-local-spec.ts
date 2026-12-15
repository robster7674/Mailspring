import { Account, AccountStore } from 'mailspring-exports';
import {
  AccountLocalSettingsForm,
  emailAddressForLocalArchive,
} from '../lib/page-account-settings-local';

function formFor(settings: Partial<Account['settings']>, name = 'Old Mail') {
  const account = new Account({ name, provider: 'local', settings } as any);
  const onConnect = jasmine.createSpy('onConnect');
  const form = new AccountLocalSettingsForm({
    account,
    errorFieldNames: [],
    submitting: false,
    onConnect,
    onFieldChange: () => {},
    onFieldKeyPress: () => {},
  });
  return { form, onConnect };
}

describe('AccountLocalSettingsForm', function () {
  it('needs a name and a folder before it can be submitted', function () {
    const validate = AccountLocalSettingsForm.validateAccount;
    expect(validate(new Account({ name: 'Old Mail', settings: {} } as any)).populated).toBe(false);
    expect(
      validate(new Account({ name: '', settings: { archive_path: '/mail' } } as any)).populated
    ).toBe(false);
    expect(
      validate(new Account({ name: 'Old Mail', settings: { archive_path: '/mail' } } as any))
    ).toEqual({ errorMessage: null, errorFieldNames: [], populated: true });
  });

  it('rejects a relative folder path', function () {
    const result = AccountLocalSettingsForm.validateAccount(
      new Account({ name: 'Old Mail', settings: { archive_path: 'mail' } } as any)
    );
    expect(result.errorFieldNames).toEqual(['settings.archive_path']);
  });

  it('connects a local account named after the archive, with only the folder in its settings', function () {
    const { form, onConnect } = formFor({ archive_path: '/home/me/Old Mail', imap_host: 'x' });
    form.submit();
    const account: Account = onConnect.calls[0].args[0];
    expect(account.provider).toBe('local');
    expect(account.settings).toEqual({ archive_path: '/home/me/Old Mail' } as any);
    expect(account.label).toBe('Old Mail');
    expect(account.emailAddress).toBe(emailAddressForLocalArchive('/home/me/Old Mail'));
  });

  it('keeps the address of an archive being reconnected to a moved folder', function () {
    const { form, onConnect } = formFor({ archive_path: '/media/new/Old Mail' });
    form.props.account.emailAddress = 'archive-0123456789@local.invalid';
    form.submit();
    expect(onConnect.calls[0].args[0].emailAddress).toBe('archive-0123456789@local.invalid');
  });

  it('treats a symlink to an archive as the same archive', function () {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-'));
    const link = `${dir}-link`;
    fs.symlinkSync(dir, link);
    try {
      expect(emailAddressForLocalArchive(link)).toBe(emailAddressForLocalArchive(dir));
    } finally {
      fs.unlinkSync(link);
      fs.rmdirSync(dir);
    }
  });

  it('gives each folder its own undeliverable address, so two archives are two accounts', function () {
    const a = emailAddressForLocalArchive('/home/me/Archive A');
    expect(a).toMatch(/^archive-[0-9a-f]{10}@local\.invalid$/);
    expect(emailAddressForLocalArchive('/home/me/Archive A')).toBe(a);
    expect(emailAddressForLocalArchive('/home/me/Archive B')).not.toBe(a);
  });

  it('keeps the archive out of the From addresses', function () {
    const archive = new Account({
      id: 'local-archive-id',
      provider: 'local',
      emailAddress: emailAddressForLocalArchive('/mail'),
      settings: { archive_path: '/mail' },
      aliases: [],
    } as any);
    const store = AccountStore as any;
    const accounts = store._accounts;
    store._accounts = [...accounts, archive];
    store._caches = {};
    try {
      expect(AccountStore.aliases().map((c) => c.email)).not.toContain(archive.emailAddress);
      expect(AccountStore.aliases().length).toBeGreaterThan(0);
    } finally {
      store._accounts = accounts;
      store._caches = {};
    }
  });
});
