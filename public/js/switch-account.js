// Legacy compatibility shim. Account sessions are managed in Account Windows.
function switchAccountNow(){
  if (typeof showToast === 'function') showToast('Open the selected Account Window and sign in manually.', 'err');
}
