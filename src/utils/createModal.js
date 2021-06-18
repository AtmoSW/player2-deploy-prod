exports.createModal = () => {
  const section = document.querySelector('section');
  const div = document.createElement('div');
  const form = document.createElement('form');
  const label = document.createElement('label');
  const formInput = document.createElement('input');
  const formBtn = document.createElement('button');
  const errMsg = document.createElement('p');

  div.setAttribute('id', 'blur');

  form.setAttribute('id', 'modalForm');

  label.innerHTML = 'Digite aqui a Hash da máquina';

  formInput.type = 'text';
  formInput.setAttribute('id', 'formInput');
  formInput.setAttribute('name', 'hash');

  formInput.addEventListener('click', () => {
    errMsg.innerHTML = '';
  });

  formBtn.innerHTML = 'Enviar';
  formBtn.setAttribute('id', 'formBtn');
  formBtn.setAttribute('type', 'submit');

  errMsg.setAttribute('id', 'errorMsg');

  // Estrutura HTML
  // section
  //     div id: blur
  //     form id: modalForm
  //        input id: formInput
  //        button id: formBtn

  form.appendChild(label);
  form.appendChild(formInput);
  form.appendChild(formBtn);
  form.appendChild(errMsg);

  section.appendChild(form);
  section.appendChild(div);
};
