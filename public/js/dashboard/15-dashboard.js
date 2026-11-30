document.addEventListener('click', async (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const button = target?.closest('.remove-grading');
  if (!button) return;

  let user;
  try {
    user = JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    alert('Unable to read your session. Please sign in again.');
    return;
  }

  const schoolId = user.school_id || new URLSearchParams(location.search).get('school_id');
  const token = localStorage.getItem('token');
  const systemId = button.dataset.gradingId;

  if (!schoolId || !token || !systemId) {
    alert('Your session or grading-system details are missing. Please sign in again.');
    return;
  }

  const system = (window.pmGradingSystems || []).find(
    item => String(item.id) === String(systemId)
  );

  if (!confirm('Remove grading system "' + (system?.name || 'this system') + '" from active use?')) {
    return;
  }

  button.disabled = true;

  try {
    const response = await fetch(
      '/api/grading/' + encodeURIComponent(schoolId) + '/systems/' + encodeURIComponent(systemId),
      { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } }
    );
    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.error || 'Request failed (' + response.status + ')');
    }

    button.closest('.item')?.remove();

    const list = document.getElementById('gradingList');
    if (list && !list.querySelector('.item')) {
      list.innerHTML = '<div class="notice">No grading systems created yet.</div>';
    }
  } catch (error) {
    alert('Unable to remove grading system: ' + error.message);
    button.disabled = false;
  }
});
