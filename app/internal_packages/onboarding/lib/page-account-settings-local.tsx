import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { localized, Account } from 'mailspring-exports';

import CreatePageForForm from './decorators/create-page-for-form';
import FormField from './form-field';

const LOCAL_ARCHIVE_DOMAIN = '@local.invalid';

// A local archive has no mailbox of its own, but accounts are matched by address, so each
// archive gets one derived from its directory. `.invalid` (RFC 2606) can never be delivered to.
// The real path is hashed, so a symlink to an archive is the same archive.
export function emailAddressForLocalArchive(archivePath: string) {
  let resolved = path.resolve(archivePath);
  try {
    resolved = fs.realpathSync.native(resolved);
  } catch (err) {
    // Not created yet: mailsync creates it when the account is tested.
  }
  const hash = crypto.createHash('sha256').update(resolved.normalize('NFC'), 'utf8').digest('hex');
  return `archive-${hash.substr(0, 10)}${LOCAL_ARCHIVE_DOMAIN}`;
}

interface AccountLocalSettingsFormProps {
  account: Account;
  errorFieldNames: string[];
  submitting: boolean;
  onConnect: (account: Account) => void;
  onFieldChange: (
    event: { target: { id: string; value: any } },
    options?: { afterSetState?: () => void }
  ) => void;
  onFieldKeyPress: () => void;
}

export class AccountLocalSettingsForm extends React.Component<AccountLocalSettingsFormProps> {
  static displayName = 'AccountLocalSettingsForm';

  static submitLabel = () => localized('Add Archive');

  static titleLabel = (providerConfig: { title?: string; displayName: string }) =>
    providerConfig.title || providerConfig.displayName;

  static subtitleLabel = (providerConfig: { note?: React.ReactNode }) => providerConfig.note;

  static validateAccount = (account: Account) => {
    const errorFieldNames = [];
    let errorMessage = null;
    const archivePath = account.settings.archive_path;

    if (!account.name || !archivePath) {
      return { errorMessage, errorFieldNames, populated: false };
    }
    if (!path.isAbsolute(archivePath)) {
      errorFieldNames.push('settings.archive_path');
      errorMessage = localized('Please choose a folder for the archive.');
    }
    return { errorMessage, errorFieldNames, populated: true };
  };

  submit() {
    const account = this.props.account.clone();
    account.provider = 'local';
    account.settings = { archive_path: account.settings.archive_path } as Account['settings'];
    // Reconnecting an archive (its folder moved to another drive, say) keeps its address and
    // so its id, rather than adding a second account.
    if (!account.emailAddress || !account.emailAddress.endsWith(LOCAL_ARCHIVE_DOMAIN)) {
      account.emailAddress = emailAddressForLocalArchive(account.settings.archive_path);
    }
    account.label = account.name;
    this.props.onConnect(account);
  }

  _onChooseFolder = () => {
    AppEnv.showOpenDialog(
      {
        title: localized('Choose a folder for the archive'),
        properties: ['openDirectory', 'createDirectory'],
      },
      (paths) => {
        if (paths && paths.length > 0) {
          this.props.onFieldChange({ target: { id: 'settings.archive_path', value: paths[0] } });
        }
      }
    );
  };

  render() {
    return (
      <form className="settings">
        <FormField field="name" title={localized('Archive Name')} {...this.props} />
        <FormField field="settings.archive_path" title={localized('Folder')} {...this.props} />
        <div className="btn" onClick={this._onChooseFolder} style={{ marginTop: 6 }}>
          {localized('Choose Folder')}&hellip;
        </div>
      </form>
    );
  }
}

export default CreatePageForForm(AccountLocalSettingsForm);
