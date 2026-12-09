import SwiftUI

struct ReadView: View {
    @ObservedObject var model: ReadModel
    @FocusState private var pinFocused: Bool

    var body: some View {
        VStack(spacing: 24) {
            Image(systemName: "person.text.rectangle")
                .font(.system(size: 56))
                .foregroundColor(.accentColor)
            Text("Leitura do Cartão de Cidadão")
                .font(.title2.bold())
            content
                .multilineTextAlignment(.center)
                .frame(maxWidth: 440)
        }
        .padding(40)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder private var content: some View {
        switch model.step {
        case .idle:
            Text("Abra esta app a partir da página de leitura (botão \"Ler Cartão de Cidadão\").")

        case .pin:
            VStack(spacing: 16) {
                Text("Introduza o PIN da morada do Cartão de Cidadão. O PIN fica neste iPad.")
                SecureField("PIN da morada", text: $model.pin)
                    .keyboardType(.numberPad)
                    .textFieldStyle(.roundedBorder)
                    .frame(maxWidth: 240)
                    .focused($pinFocused)
                    .onSubmit(model.start)
                if let error = model.pinError {
                    Text(error).foregroundColor(.red)
                }
                HStack(spacing: 16) {
                    Button("Cancelar", role: .cancel, action: model.cancel)
                        .buttonStyle(.bordered)
                    Button("Ler cartão", action: model.start)
                        .buttonStyle(.borderedProminent)
                }
            }
            .onAppear { pinFocused = true }

        case .waitingForCard:
            VStack(spacing: 16) {
                ProgressView()
                Text("Ligue o leitor de cartões ao iPad e insira o Cartão de Cidadão.")
                Button("Cancelar", action: model.cancel)
                    .buttonStyle(.bordered)
            }

        case .reading:
            VStack(spacing: 16) {
                ProgressView()
                Text("A ler o cartão. Não retire o cartão do leitor.")
            }

        case .done:
            VStack(spacing: 16) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 40))
                    .foregroundColor(.green)
                Text("Cartão lido. Volte ao browser: os dados aparecem no formulário.")
            }

        case .failed(let message):
            VStack(spacing: 16) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .font(.system(size: 40))
                    .foregroundColor(.orange)
                Text(message)
                Text("Volte ao browser e tente de novo.")
                    .foregroundColor(.secondary)
            }
        }
    }
}
