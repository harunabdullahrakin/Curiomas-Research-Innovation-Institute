import { MEMBER_PERMISSIONS, PERMISSION_LABELS, roleLabel } from '../../shared/portal-permissions.js';

export function renderTeamAccess() {
  return `
    <div id="tab-permissions" class="portal-tab-content" style="display:none">
      <header class="team-heading">
        <div><h1>Team access</h1><p>Invite someone with a role and any extra permissions in one step.</p></div>
      </header>
      <div class="team-access-grid">
        <section class="portal-card team-card" aria-labelledby="teamFormTitle">
          <h2 id="teamFormTitle">Invite a member</h2>
          <form id="teamAccessForm" hidden>
            <div class="form-group"><label class="form-label" for="teamEmail">Google email</label>
              <input class="form-input" id="teamEmail" name="email" type="email" required maxlength="254" placeholder="name@example.com"></div>
            <div class="form-group"><label class="form-label" for="teamName">Display name <span class="team-optional">Optional</span></label>
              <input class="form-input" id="teamName" name="name" maxlength="120" placeholder="Full name"></div>
            <div class="form-group"><label class="form-label" for="teamRole">Role</label>
              <select class="form-input" id="teamRole" name="role"></select>
              <p id="teamRoleInfo" class="team-help"></p></div>
            <fieldset id="teamPermissions" class="team-permissions"><legend id="teamPermissionLegend">Extra permissions</legend><div id="teamPermissionChoices"></div></fieldset>
            <div class="team-actions"><button class="btn btn-primary" id="teamSave" type="submit">Create invite</button>
              <button class="btn btn-secondary" id="teamCancel" type="button" hidden>Cancel edit</button></div>
          </form>
          <p id="teamNotice" class="team-notice" role="status"></p>
          <div id="teamShare" class="team-share" hidden>
            <strong>Share this invite</strong><p>The recipient signs in with the exact Google email you entered.</p>
            <div class="team-actions"><button class="btn btn-secondary" id="teamCopy" type="button">Copy invite</button>
              <a class="btn btn-secondary" id="teamEmailDraft">Open email draft</a></div>
          </div>
        </section>
        <section class="portal-card team-card" aria-labelledby="teamPeopleTitle">
          <div class="team-list-heading"><h2 id="teamPeopleTitle">People and invites</h2>
            <input type="search" id="teamSearch" class="form-input" aria-label="Find a member" placeholder="Search name or email"></div>
          <div id="teamPeople" class="team-people" aria-live="polite"></div>
        </section>
      </div>
    </div>`;
}

const loginUrl = 'https://www.curiomas.zone.id/login';

function textElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function action(label, callback) {
  const button = textElement('button', label, 'btn btn-secondary btn-sm');
  button.type = 'button';
  button.addEventListener('click', callback);
  return button;
}

async function requestTeam(method = 'GET', values) {
  const response = await fetch('/api/auth/users', {
    method,
    ...(values ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) } : {}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Team access could not be updated.');
  return result;
}

export function mountTeamAccess() {
  const form = document.getElementById('teamAccessForm');
  if (!form || form.dataset.ready) return;
  form.dataset.ready = 'true';

  const get = id => document.getElementById(id);
  const email = get('teamEmail');
  const name = get('teamName');
  const role = get('teamRole');
  const choices = get('teamPermissionChoices');
  const save = get('teamSave');
  const notice = get('teamNotice');
  const list = get('teamPeople');
  const search = get('teamSearch');
  const share = get('teamShare');
  const cancel = get('teamCancel');
  let members = [];
  let editing;
  let inviteMessage;
  let loaded = false;
  let available = [];

  function status(message = '') { notice.textContent = message; }

  function roleInfo() {
    const admin = role.value === 'admin';
    const custom = role.value === 'custom';
    get('teamRoleInfo').textContent = admin
      ? 'Manage members, invitations, and institute content and settings.'
      : custom ? 'Choose exactly what this person can do.'
      : 'Edit and publish articles, manage research and datasets, update academics, and upload media.';
    get('teamPermissionLegend').textContent = custom ? 'Permissions' : 'Extra permissions';
    for (const label of choices.querySelectorAll('label')) {
      label.hidden = !custom && MEMBER_PERMISSIONS.includes(label.querySelector('input').value);
    }
    get('teamPermissions').hidden = admin || !available.some(key => custom || !MEMBER_PERMISSIONS.includes(key));
  }

  function resetForm() {
    editing = undefined;
    form.reset();
    email.readOnly = false;
    role.selectedIndex = 0;
    get('teamFormTitle').textContent = 'Invite a member';
    save.textContent = 'Create invite';
    cancel.hidden = true;
    roleInfo();
  }

  function shareInvite(recipient, displayName, selectedRole) {
    const greeting = displayName && displayName !== recipient ? `Hi ${displayName},\n\n` : '';
    inviteMessage = `${greeting}You’re invited to join the Curiomas Research & Innovation Institute portal as a ${roleLabel(selectedRole)}.\n\nOpen ${loginUrl} and choose Continue with AmarAuth. Sign in with ${recipient} to accept your invitation.`;
    get('teamEmailDraft').href = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent('Your Curiomas invitation')}&body=${encodeURIComponent(inviteMessage)}`;
    share.hidden = false;
  }

  function editMember(member) {
    editing = member;
    email.value = member.email;
    email.readOnly = true;
    name.value = member.name;
    role.value = member.accessRole;
    for (const input of choices.querySelectorAll('input')) input.checked = member.grants.includes(input.value);
    get('teamFormTitle').textContent = 'Edit access';
    save.textContent = 'Save access';
    cancel.hidden = false;
    share.hidden = true;
    status();
    roleInfo();
    role.focus();
  }

  async function revoke(member) {
    const prompt = member.status === 'Invited' ? 'Cancel this invitation?' : 'Revoke portal access for this member?';
    if (!window.confirm(prompt)) return;
    try {
      await requestTeam('DELETE', { email: member.email, revision: member.revision });
      if (editing?.email === member.email) resetForm();
      status(member.status === 'Invited' ? 'Invitation cancelled.' : 'Access revoked.');
      await refresh();
    } catch (error) { status(error.message); }
  }

  function renderPeople() {
    const filter = search.value.trim().toLowerCase();
    list.replaceChildren();
    const visible = members.filter(member => `${member.name} ${member.email}`.toLowerCase().includes(filter));
    if (!visible.length) {
      list.append(textElement('p', filter ? 'No people match your search.' : 'No invites to show.', 'team-help'));
      return;
    }
    for (const member of visible) {
      const row = textElement('article', '', 'team-person');
      const identity = textElement('div', '', 'team-identity');
      identity.append(textElement('strong', member.name), textElement('span', member.email, 'team-help'));
      const summary = textElement('div', '', 'team-person-summary');
      const state = member.status === 'Disabled' ? 'Revoked' : member.status;
      summary.append(textElement('span', member.role, 'team-badge'), textElement('span', state, 'team-badge'));
      if (member.grants?.length) {
        summary.append(textElement('span', member.grants.map(key => PERMISSION_LABELS[key]).join(' · '), 'team-help'));
      }
      identity.append(summary);
      const actions = textElement('div', '', 'team-actions');
      if (member.status === 'Invited') actions.append(action('Share invite', () => shareInvite(member.email, member.name, member.accessRole)));
      if (member.editable && member.status === 'Disabled') {
        actions.append(action('Invite again', () => { resetForm(); email.value = member.email; name.value = member.name; email.focus(); }));
      }
      if (member.editable && member.status !== 'Disabled') {
        actions.append(action('Edit access', () => editMember(member)),
          action(member.status === 'Invited' ? 'Cancel invite' : 'Revoke', () => revoke(member)));
      }
      row.append(identity, actions);
      list.append(row);
    }
  }

  async function refresh() {
    const result = await requestTeam();
    members = result.members;
    if (!loaded) {
      available = result.grantable;
      role.replaceChildren(...result.roles.map(value => new Option(roleLabel(value), value)));
      for (const key of available) {
        if (!PERMISSION_LABELS[key]) continue;
        const label = textElement('label', '', 'team-permission');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = key;
        label.append(checkbox, document.createTextNode(PERMISSION_LABELS[key]));
        choices.append(label);
      }
      form.hidden = !result.canInvite;
      loaded = true;
      resetForm();
    }
    renderPeople();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const member = editing;
    const recipient = email.value.trim().toLowerCase();
    const displayName = name.value.trim();
    const selectedRole = role.value;
    const grants = selectedRole === 'admin' ? [] : [...choices.querySelectorAll('input:checked')]
      .filter(input => !input.closest('label').hidden).map(input => input.value);
    save.disabled = true;
    status();
    share.hidden = true;
    try {
      await requestTeam(member ? 'PATCH' : 'POST', { email: recipient, name: displayName,
        role: selectedRole, grants, revision: member?.revision });
      resetForm();
      if (!member) shareInvite(recipient, displayName, selectedRole);
      status(member ? 'Access saved.' : 'Invite created and ready to share.');
      await refresh();
    } catch (error) { status(error.message); }
    finally { save.disabled = false; }
  });
  role.addEventListener('change', roleInfo);
  search.addEventListener('input', renderPeople);
  cancel.addEventListener('click', () => { resetForm(); status(); });
  get('teamCopy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(inviteMessage);
      status('Invite copied.');
    } catch { status('Use Open email draft to share this invitation.'); }
  });
  window.refreshTeamAccess = () => refresh().catch(error => status(error.message));
  window.refreshTeamAccess();
}
